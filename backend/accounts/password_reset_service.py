import hashlib
import hmac
import logging
from datetime import timedelta
from urllib.parse import urlparse

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from .email_service import EmailServiceError, send_email
from .models import PasswordResetRequestLog, StudentVerificationChallenge, VerificationQuotaLock

logger = logging.getLogger(__name__)
User = get_user_model()

GENERIC_RESET_REQUEST_MESSAGE = (
    'If an eligible account exists with this email address, a password reset link will be sent.'
)
INVALID_TOKEN_MESSAGE = 'This password reset link is invalid or has expired.'


class PasswordRecoveryError(Exception):
    def __init__(self, message, code='password_recovery_error', status_code=400, field_errors=None, retry_after=None):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.field_errors = field_errors
        self.retry_after = retry_after


class PasswordRecoveryRateLimitError(PasswordRecoveryError):
    def __init__(self, message='Too many password reset attempts. Please try again later.', code='rate_limit_exceeded', retry_after=60):
        super().__init__(message, code=code, status_code=429, retry_after=retry_after)


def normalize_account_email(raw_email):
    cleaned = (raw_email or '').strip().lower()
    if not cleaned or len(cleaned) > 254:
        raise PasswordRecoveryError(
            'Enter a valid email address.',
            code='invalid_email',
            field_errors={'email': ['Enter a valid email address.']},
        )
    try:
        validate_email(cleaned)
    except DjangoValidationError:
        raise PasswordRecoveryError(
            'Enter a valid email address.',
            code='invalid_email',
            field_errors={'email': ['Enter a valid email address.']},
        )
    return cleaned


def hash_email_identifier(normalized_email):
    key = settings.SECRET_KEY.encode('utf-8')
    payload = f'cu_marketplace:pw_reset:{normalized_email}'.encode('utf-8')
    return hmac.new(key, payload, hashlib.sha256).hexdigest()


def get_validated_frontend_origin():
    raw_origin = (getattr(settings, 'FRONTEND_URL', '') or '').strip().rstrip('/')
    if not raw_origin:
        raise PasswordRecoveryError('Frontend origin is not configured.', code='invalid_frontend_origin', status_code=500)

    parsed = urlparse(raw_origin)
    if not parsed.scheme or not parsed.netloc:
        raise PasswordRecoveryError('Frontend origin configuration is invalid.', code='invalid_frontend_origin', status_code=500)

    if not settings.DEBUG and parsed.scheme.lower() != 'https':
        raise PasswordRecoveryError('HTTPS is required for FRONTEND_URL in production.', code='insecure_frontend_origin', status_code=500)

    if settings.DEBUG and parsed.scheme.lower() not in ('http', 'https'):
        raise PasswordRecoveryError('Invalid FRONTEND_URL scheme.', code='invalid_frontend_origin', status_code=500)

    return f'{parsed.scheme.lower()}://{parsed.netloc}'


def build_reset_link(uid, token):
    origin = get_validated_frontend_origin()
    return f'{origin}/reset-password#uid={uid}&token={token}'


def is_user_eligible_for_password_reset(user):
    if not user or not user.is_active:
        return False
    # Exclude privileged staff/superuser accounts from self-service public password recovery
    if user.is_staff or user.is_superuser:
        return False
    # Do not silently set local passwords for Google-only unusable-password accounts
    if not user.has_usable_password():
        return False
    return True


def _shared_smtp_capacity_available(*, now):
    since_24h = now - timedelta(hours=24)
    shared_budget = getattr(settings, 'SHARED_SMTP_DAILY_BUDGET', 450)
    reserved_otp_cap = getattr(settings, 'STUDENT_OTP_MAX_GLOBAL_24H', 350)

    otp_24h = StudentVerificationChallenge.objects.filter(created_at__gte=since_24h).count()
    recovery_24h = PasswordResetRequestLog.objects.filter(
        action__in=[PasswordResetRequestLog.Action.REQUEST, PasswordResetRequestLog.Action.CONFIRM_EMAIL],
        email_dispatched=True,
        created_at__gte=since_24h,
    ).count()

    reserved_otp_remaining = max(0, reserved_otp_cap - otp_24h)
    return (otp_24h + recovery_24h + reserved_otp_remaining) < shared_budget


def build_password_reset_email(reset_link, timeout_seconds):
    expiry_minutes = max(1, timeout_seconds // 60)
    subject = 'Reset your CUmarketplace password'

    plain_text = (
        'Hello,\n\n'
        'We received a request to reset the password for your CUmarketplace account.\n\n'
        f'Open this link to create a new password:\n{reset_link}\n\n'
        f'This link expires in {expiry_minutes} minutes and can only be used successfully once.\n\n'
        'If you did not request a password reset, you can safely ignore this email. '
        'Your password will remain unchanged.\n\n'
        'For your security, do not share this link with anyone.\n\n'
        'CUmarketplace Team'
    )

    html_message = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Reset your CUmarketplace password</title>
</head>
<body style="margin:0;padding:0;background-color:#0B0F0D;font-family:Arial,Helvetica,sans-serif;color:#D9C7A3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#0B0F0D;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:540px;background-color:#1F2A1F;border:1px solid #3E5A3F;border-radius:12px;">
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #3E5A3F;">
              <p style="margin:0 0 6px 0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#B08D57;font-weight:bold;">
                CUmarketplace · Account Security
              </p>
              <h1 style="margin:0;font-size:22px;line-height:1.3;color:#D9C7A3;font-weight:bold;">
                Reset your CUmarketplace password
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#D9C7A3;">
                Hello,
              </p>
              <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;color:#D9C7A3;">
                We received a request to reset the password for your CUmarketplace account. Use the button below to create a new password.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
                <tr>
                  <td align="center" style="border-radius:8px;background-color:#D9C7A3;border:1px solid #B08D57;">
                    <a href="{reset_link}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:bold;color:#0B0F0D;text-decoration:none;border-radius:8px;">
                      Reset Password
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.5;color:#8CA98C;">
                This link expires in <strong style="color:#D9C7A3;">{expiry_minutes} minutes</strong> and can only be used successfully once.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#3E5A3F;border-radius:8px;margin:18px 0;">
                <tr>
                  <td style="padding:14px 16px;font-size:13px;line-height:1.5;color:#D9C7A3;">
                    <strong style="color:#B08D57;">Security Notice:</strong> For your security, do not share this link with anyone. If you did not request a password reset, you can safely ignore this email and your password will remain unchanged.
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:12px;line-height:1.5;color:#8CA98C;word-break:break-all;">
                If the button above does not work, copy and paste this link into your browser:<br>
                <span style="color:#D9C7A3;">{reset_link}</span>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

    return subject, plain_text, html_message


def build_password_changed_email():
    subject = 'Your CUmarketplace password has been changed'
    plain_text = (
        'Your CUmarketplace account password was successfully changed.\n\n'
        'If you did not make this change, secure your registered email account and recover '
        'your CUmarketplace account again immediately.\n\n'
        'CUmarketplace Team'
    )
    html_message = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Your CUmarketplace password has been changed</title>
</head>
<body style="margin:0;padding:0;background-color:#0B0F0D;font-family:Arial,Helvetica,sans-serif;color:#D9C7A3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#0B0F0D;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:540px;background-color:#1F2A1F;border:1px solid #3E5A3F;border-radius:12px;">
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #3E5A3F;">
              <p style="margin:0 0 6px 0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#B08D57;font-weight:bold;">
                CUmarketplace · Security Alert
              </p>
              <h1 style="margin:0;font-size:22px;line-height:1.3;color:#D9C7A3;font-weight:bold;">
                Your CUmarketplace password has been changed
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#D9C7A3;">
                Your CUmarketplace account password was successfully changed and all existing active sessions have been signed out.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#3E5A3F;border-radius:8px;margin:18px 0;">
                <tr>
                  <td style="padding:14px 16px;font-size:13px;line-height:1.5;color:#D9C7A3;">
                    <strong style="color:#B08D57;">Didn&apos;t make this change?</strong> Secure your registered email account and recover your CUmarketplace account again immediately.
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:13px;color:#8CA98C;">
                CUmarketplace Team
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""
    return subject, plain_text, html_message


def request_password_reset(*, raw_email, client_ip=None):
    """
    Handle public Forgot Password request securely with zero enumeration:
    - Enforces per-email cooldown/hourly/daily and per-IP hourly limits uniformly across
      both registered and unregistered email addresses using HMAC digests.
    - Enforces shared Gmail SMTP quota reserving university verification capacity.
    - Sends reset link outside database locks only for eligible unique accounts.
    """
    normalized_email = normalize_account_email(raw_email)
    email_digest = hash_email_identifier(normalized_email)

    cooldown_seconds = getattr(settings, 'PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS', 60)
    max_per_email_hour = getattr(settings, 'PASSWORD_RESET_MAX_EMAILS_PER_HOUR', 3)
    max_per_email_day = getattr(settings, 'PASSWORD_RESET_MAX_EMAILS_PER_DAY', 5)
    max_per_ip_hour = getattr(settings, 'PASSWORD_RESET_MAX_IP_PER_HOUR', 10)
    timeout_seconds = getattr(settings, 'PASSWORD_RESET_TIMEOUT', 900)

    # Validate frontend origin early so misconfigurations surface consistently
    get_validated_frontend_origin()

    recipient_to_send = None
    reset_link = None

    with transaction.atomic():
        matches = list(User.objects.filter(email__iexact=normalized_email)[:2])
        candidate = matches[0] if len(matches) == 1 else None
        eligible = is_user_eligible_for_password_reset(candidate)

        if eligible and candidate is not None:
            candidate = User.objects.select_for_update().get(pk=candidate.pk)
            eligible = is_user_eligible_for_password_reset(candidate)

        VerificationQuotaLock.objects.get_or_create(key='global_otp')
        VerificationQuotaLock.objects.select_for_update().get(key='global_otp')

        now = timezone.now()
        since_1h = now - timedelta(hours=1)
        since_24h = now - timedelta(hours=24)

        email_logs = PasswordResetRequestLog.objects.filter(
            email_hmac=email_digest,
            action=PasswordResetRequestLog.Action.REQUEST,
        )
        latest_email_log = email_logs.order_by('-created_at').first()
        if latest_email_log:
            elapsed = (now - latest_email_log.created_at).total_seconds()
            if elapsed < cooldown_seconds:
                retry_after = max(1, int(cooldown_seconds - elapsed + 0.999))
                raise PasswordRecoveryRateLimitError(
                    'Please wait before submitting another password reset request.',
                    code='reset_cooldown',
                    retry_after=retry_after,
                )

        if email_logs.filter(created_at__gte=since_1h).count() >= max_per_email_hour:
            raise PasswordRecoveryRateLimitError(
                'Too many password reset requests for this request. Please try again later.',
                code='reset_hourly_limit',
                retry_after=3600,
            )

        if email_logs.filter(created_at__gte=since_24h).count() >= max_per_email_day:
            raise PasswordRecoveryRateLimitError(
                'Daily password reset request limit reached. Please try again tomorrow.',
                code='reset_daily_limit',
                retry_after=3600,
            )

        if client_ip:
            ip_hour_count = PasswordResetRequestLog.objects.filter(
                request_ip=client_ip,
                action=PasswordResetRequestLog.Action.REQUEST,
                created_at__gte=since_1h,
            ).count()
            if ip_hour_count >= max_per_ip_hour:
                raise PasswordRecoveryRateLimitError(
                    'Too many password reset requests from this network. Please try again later.',
                    code='reset_ip_limit',
                    retry_after=3600,
                )

        should_dispatch = False
        if eligible and candidate is not None and _shared_smtp_capacity_available(now=now):
            uid = urlsafe_base64_encode(force_bytes(candidate.pk))
            token = default_token_generator.make_token(candidate)
            reset_link = build_reset_link(uid, token)
            recipient_to_send = candidate.email
            should_dispatch = True

        # Always log request digest uniformly regardless of account existence to prevent enumeration
        PasswordResetRequestLog.objects.create(
            email_hmac=email_digest,
            request_ip=client_ip,
            action=PasswordResetRequestLog.Action.REQUEST,
            email_dispatched=should_dispatch,
        )

    if recipient_to_send and reset_link:
        subject, plain_text, html_message = build_password_reset_email(reset_link, timeout_seconds)
        try:
            send_email(
                subject=subject,
                recipient_email=recipient_to_send,
                message=plain_text,
                html_message=html_message,
            )
        except EmailServiceError:
            # Sanitized failure already logged in email_service; never leak existence or credentials
            logger.warning('Password reset email delivery failed safely without leaking credentials.')

    return {'message': GENERIC_RESET_REQUEST_MESSAGE}


def _record_and_check_validate_ip_limit(client_ip):
    if not client_ip:
        return
    window_seconds = getattr(settings, 'PASSWORD_RESET_VALIDATE_WINDOW_SECONDS', 900)
    max_attempts = getattr(settings, 'PASSWORD_RESET_MAX_VALIDATE_IP_WINDOW', 20)
    now = timezone.now()
    since = now - timedelta(seconds=window_seconds)

    with transaction.atomic():
        count = PasswordResetRequestLog.objects.filter(
            request_ip=client_ip,
            action=PasswordResetRequestLog.Action.VALIDATE,
            created_at__gte=since,
        ).count()
        if count >= max_attempts:
            raise PasswordRecoveryRateLimitError(
                'Too many verification attempts. Please wait and try again.',
                code='validate_rate_limit',
                retry_after=window_seconds,
            )
        PasswordResetRequestLog.objects.create(
            email_hmac='',
            request_ip=client_ip,
            action=PasswordResetRequestLog.Action.VALIDATE,
            email_dispatched=False,
        )


def _decode_candidate_user(raw_uid):
    if not raw_uid or not isinstance(raw_uid, str):
        return None
    try:
        uid_int = int(force_str(urlsafe_base64_decode(raw_uid.strip())))
    except (TypeError, ValueError, OverflowError):
        return None
    if uid_int < 1 or uid_int > 9223372036854775807:
        return None
    return User.objects.filter(pk=uid_int).first()


def validate_password_reset_token(*, raw_uid, raw_token, client_ip=None):
    """
    Read-only token validation. Does not consume the token or modify user state.
    """
    _record_and_check_validate_ip_limit(client_ip)

    token = raw_token.strip() if isinstance(raw_token, str) else ''
    candidate = _decode_candidate_user(raw_uid)
    if (
        not token
        or not is_user_eligible_for_password_reset(candidate)
        or not default_token_generator.check_token(candidate, token)
    ):
        raise PasswordRecoveryError(INVALID_TOKEN_MESSAGE, code='invalid_or_expired_token', status_code=400)

    return {'valid': True}


def _send_confirmation_email_after_commit(user_id, client_ip):
    try:
        user = User.objects.filter(pk=user_id, is_active=True).first()
        if not user or not user.email:
            return

        with transaction.atomic():
            VerificationQuotaLock.objects.get_or_create(key='global_otp')
            VerificationQuotaLock.objects.select_for_update().get(key='global_otp')
            now = timezone.now()
            if not _shared_smtp_capacity_available(now=now):
                logger.warning('Skipped password change confirmation email due to shared SMTP daily budget.')
                return

            PasswordResetRequestLog.objects.create(
                email_hmac=hash_email_identifier(user.email.strip().lower()),
                request_ip=client_ip,
                action=PasswordResetRequestLog.Action.CONFIRM_EMAIL,
                email_dispatched=True,
            )

        subject, plain_text, html_message = build_password_changed_email()
        send_email(
            subject=subject,
            recipient_email=user.email,
            message=plain_text,
            html_message=html_message,
        )
    except Exception:
        logger.warning('Failed to send post-reset confirmation email without rolling back password change.')


def confirm_password_reset(*, raw_uid, raw_token, new_password, confirm_password, client_ip=None):
    """
    Atomically validate token under PostgreSQL row lock, enforce Django password policy,
    prevent current password reuse, update password + increment auth_version to revoke all
    JWT/refresh/WebSocket sessions, and send security confirmation email on commit.
    """
    _record_and_check_validate_ip_limit(client_ip)

    token = raw_token.strip() if isinstance(raw_token, str) else ''
    if new_password is None or confirm_password is None or new_password == '' or confirm_password == '':
        raise PasswordRecoveryError(
            'Both new password and confirmation are required.',
            code='password_required',
            field_errors={'new_password': ['New password and confirmation are required.']},
        )

    if new_password != confirm_password:
        raise PasswordRecoveryError(
            'Passwords do not match.',
            code='password_mismatch',
            field_errors={'confirm_password': ["Password fields didn't match."]},
        )

    candidate = _decode_candidate_user(raw_uid)
    if not candidate or not token:
        raise PasswordRecoveryError(INVALID_TOKEN_MESSAGE, code='invalid_or_expired_token', status_code=400)

    with transaction.atomic():
        locked_user = User.objects.select_for_update().filter(pk=candidate.pk).first()
        if (
            not is_user_eligible_for_password_reset(locked_user)
            or not default_token_generator.check_token(locked_user, token)
        ):
            raise PasswordRecoveryError(INVALID_TOKEN_MESSAGE, code='invalid_or_expired_token', status_code=400)

        if locked_user.check_password(new_password):
            raise PasswordRecoveryError(
                'New password must be different from your current password.',
                code='password_reused',
                field_errors={'new_password': ['New password must be different from your current password.']},
            )

        try:
            validate_password(new_password, user=locked_user)
        except DjangoValidationError as exc:
            raise PasswordRecoveryError(
                exc.messages[0] if exc.messages else 'Password does not meet security requirements.',
                code='weak_password',
                field_errors={'new_password': list(exc.messages)},
            )

        locked_user.set_password(new_password)
        locked_user.auth_version = (locked_user.auth_version or 1) + 1
        locked_user.save(update_fields=['password', 'auth_version'])

        user_id = locked_user.pk
        transaction.on_commit(lambda: _send_confirmation_email_after_commit(user_id, client_ip))

    return {'message': 'Your password has been reset successfully. Please log in again.'}


def cleanup_expired_password_reset_logs(*, retention_days=None, dry_run=False):
    days = (
        retention_days
        if retention_days is not None
        else getattr(settings, 'PASSWORD_RESET_LOG_RETENTION_DAYS', 30)
    )
    if days < 1:
        raise ValueError('retention_days must be at least 1.')
    cutoff = timezone.now() - timedelta(days=days)
    qs = PasswordResetRequestLog.objects.filter(created_at__lt=cutoff)
    if dry_run:
        return {'days': days, 'dry_run': True, 'count': qs.count()}
    deleted_count, _ = qs.delete()
    return {'days': days, 'dry_run': False, 'count': deleted_count}
