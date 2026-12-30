import ipaddress
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.utils import timezone

from .email_service import EmailServiceError, send_email
from .models import (
    PasswordResetRequestLog,
    StudentVerificationChallenge,
    University,
    UniversityEmailDomain,
    VerificationAttemptLog,
    VerificationQuotaLock,
)

User = get_user_model()


class VerificationError(Exception):
    def __init__(self, message, code='verification_error', status_code=400, retry_after=None):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.retry_after = retry_after


class OTPRateLimitError(VerificationError):
    def __init__(self, message, code='rate_limit_exceeded', retry_after=None):
        super().__init__(message, code=code, status_code=429, retry_after=retry_after)


def get_client_ip(request):
    """
    Extract client IP safely. Only trusts X-Forwarded-For when explicitly enabled
    in settings (for a trusted reverse proxy); otherwise uses REMOTE_ADDR.
    """
    raw_ip = None
    if getattr(settings, 'TRUST_X_FORWARDED_FOR', False):
        xff = request.META.get('HTTP_X_FORWARDED_FOR')
        if xff:
            raw_ip = xff.split(',')[0].strip()

    if not raw_ip:
        raw_ip = request.META.get('REMOTE_ADDR')

    if not raw_ip:
        return None

    try:
        return str(ipaddress.ip_address(raw_ip.strip()))
    except ValueError:
        return None


def normalize_email_address(raw_email):
    cleaned = (raw_email or '').strip().lower()
    if not cleaned:
        raise VerificationError('University email is required.', code='invalid_email')
    try:
        validate_email(cleaned)
    except ValidationError:
        raise VerificationError('Enter a valid university email address.', code='invalid_email')
    if '@' not in cleaned:
        raise VerificationError('Enter a valid university email address.', code='invalid_email')
    return cleaned


def validate_university_and_email(user, university_id, raw_email):
    email = normalize_email_address(raw_email)
    domain = email.rsplit('@', 1)[1]

    try:
        university = University.objects.get(pk=university_id, is_active=True)
    except University.DoesNotExist:
        raise VerificationError(
            'Selected university is invalid or currently unavailable.',
            code='invalid_university',
        )

    domain_obj = UniversityEmailDomain.objects.filter(
        university=university,
        domain=domain,
        is_active=True,
    ).first()
    if not domain_obj:
        raise VerificationError(
            'Please use an approved official student email domain for the selected university.',
            code='invalid_university_domain',
        )

    # Ensure this university email is not already verified/claimed by another account
    if User.objects.filter(university_email__iexact=email).exclude(pk=user.pk).exists():
        raise VerificationError(
            'This university email cannot be used for verification.',
            code='university_email_unavailable',
        )

    return university, email


def build_verification_email_content(otp, expiry_seconds):
    expiry_minutes = max(1, expiry_seconds // 60)
    subject = 'CUmarketplace — Verify Your University Email'

    plain_text = (
        f"CUmarketplace — University Email Verification\n\n"
        f"Your 6-digit verification code is: {otp}\n\n"
        f"This code expires in {expiry_minutes} minutes.\n\n"
        f"Security notice: Never share this code with anyone. CUmarketplace will never ask you "
        f"for your verification code in chat or over phone.\n\n"
        f"If you did not request this verification, you can safely ignore this email."
    )

    html_message = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>CUmarketplace — Verify Your University Email</title>
</head>
<body style="margin:0;padding:0;background-color:#0B0F0D;font-family:Arial,Helvetica,sans-serif;color:#D9C7A3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#0B0F0D;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:540px;background-color:#1F2A1F;border:1px solid #3E5A3F;border-radius:12px;">
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #3E5A3F;">
              <p style="margin:0 0 6px 0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#B08D57;font-weight:bold;">
                CUmarketplace · Campus Verification
              </p>
              <h1 style="margin:0;font-size:22px;line-height:1.3;color:#D9C7A3;font-weight:bold;">
                Verify Your University Email
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;color:#D9C7A3;">
                Use the six-digit verification code below to confirm your university mailbox and unlock full campus marketplace access on CUmarketplace.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;">
                <tr>
                  <td align="center" style="background-color:#0B0F0D;border:1px solid #B08D57;border-radius:10px;padding:18px 16px;">
                    <span style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:bold;letter-spacing:8px;color:#D9C7A3;">
                      {otp}
                    </span>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.5;color:#8CA98C;">
                This code will expire in <strong style="color:#D9C7A3;">{expiry_minutes} minutes</strong> and can only be used once.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#3E5A3F;border-radius:8px;margin:20px 0;">
                <tr>
                  <td style="padding:14px 16px;font-size:13px;line-height:1.5;color:#D9C7A3;">
                    <strong style="color:#B08D57;">Security Warning:</strong> Never share this verification code with anyone. CUmarketplace staff and other students never need this code.
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:13px;line-height:1.5;color:#8CA98C;">
                If you did not request university email verification, you can safely ignore this email.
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


def issue_verification_otp(user, university_id, raw_email, client_ip=None):
    """
    Validate university email, enforce multi-process PostgreSQL rate limits & cooldown,
    reserve quota before SMTP delivery, send OTP via Gmail SMTP, and update delivery status.
    Never holds database locks while waiting on SMTP network I/O.
    """
    if not user or not user.is_active:
        raise VerificationError('Account is inactive.', code='account_inactive', status_code=403)

    if user.is_student_verified:
        raise VerificationError('Your university email is already verified.', code='already_verified')

    university, email = validate_university_and_email(user, university_id, raw_email)

    expiry_seconds = getattr(settings, 'STUDENT_OTP_EXPIRY_SECONDS', 300)
    cooldown_seconds = getattr(settings, 'STUDENT_OTP_RESEND_COOLDOWN_SECONDS', 60)
    max_attempts = getattr(settings, 'STUDENT_OTP_MAX_ATTEMPTS', 5)
    max_per_user_24h = getattr(settings, 'STUDENT_OTP_MAX_PER_USER_24H', 5)
    max_per_email_24h = getattr(settings, 'STUDENT_OTP_MAX_PER_EMAIL_24H', 5)
    max_per_ip_24h = getattr(settings, 'STUDENT_OTP_MAX_PER_IP_24H', 20)
    max_global_24h = getattr(settings, 'STUDENT_OTP_MAX_GLOBAL_24H', 350)

    otp = f"{secrets.randbelow(1000000):06d}"
    otp_hash = make_password(f"{user.pk}:{email}:{otp}")

    # Phase 1: Atomic quota check, cooldown check, invalidation, and capacity reservation
    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)
        if not locked_user.is_active:
            raise VerificationError('Account is inactive.', code='account_inactive', status_code=403)
        if locked_user.is_student_verified:
            raise VerificationError('Your university email is already verified.', code='already_verified')

        if User.objects.filter(university_email__iexact=email).exclude(pk=locked_user.pk).exists():
            raise VerificationError(
                'This university email cannot be used for verification.',
                code='university_email_unavailable',
            )

        # Ensure global lock row exists and serialize rolling-window quota reservation
        VerificationQuotaLock.objects.get_or_create(key='global_otp')
        VerificationQuotaLock.objects.select_for_update().get(key='global_otp')

        now = timezone.now()
        since_24h = now - timedelta(hours=24)

        # 60-second resend cooldown
        latest_challenge = (
            StudentVerificationChallenge.objects
            .filter(user=locked_user)
            .order_by('-created_at')
            .first()
        )
        if latest_challenge:
            elapsed = (now - latest_challenge.created_at).total_seconds()
            if elapsed < cooldown_seconds:
                retry_after = max(1, int(cooldown_seconds - elapsed + 0.999))
                raise OTPRateLimitError(
                    f'Please wait {retry_after} seconds before requesting another verification code.',
                    code='resend_cooldown',
                    retry_after=retry_after,
                )

        # Rolling 24-hour quotas
        recent_24h = StudentVerificationChallenge.objects.filter(created_at__gte=since_24h)

        if recent_24h.filter(user=locked_user).count() >= max_per_user_24h:
            raise OTPRateLimitError(
                'Daily verification code limit reached for your account. Please try again tomorrow.',
                code='user_daily_limit_exceeded',
                retry_after=3600,
            )

        if recent_24h.filter(email=email).count() >= max_per_email_24h:
            raise OTPRateLimitError(
                'Daily verification code limit reached for this email address. Please try again tomorrow.',
                code='email_daily_limit_exceeded',
                retry_after=3600,
            )

        if client_ip and recent_24h.filter(request_ip=client_ip).count() >= max_per_ip_24h:
            raise OTPRateLimitError(
                'Too many verification requests from this network. Please try again later.',
                code='ip_daily_limit_exceeded',
                retry_after=3600,
            )

        if recent_24h.count() >= max_global_24h:
            raise OTPRateLimitError(
                'Verification email service is temporarily busy. Please try again later.',
                code='global_daily_limit_exceeded',
                retry_after=3600,
            )

        shared_smtp_budget = getattr(settings, 'SHARED_SMTP_DAILY_BUDGET', 450)
        recovery_24h = PasswordResetRequestLog.objects.filter(
            action__in=[
                PasswordResetRequestLog.Action.REQUEST,
                PasswordResetRequestLog.Action.CONFIRM_EMAIL,
            ],
            email_dispatched=True,
            created_at__gte=since_24h,
        ).count()
        if (recent_24h.count() + recovery_24h) >= shared_smtp_budget:
            raise OTPRateLimitError(
                'Verification email service is temporarily busy. Please try again later.',
                code='global_daily_limit_exceeded',
                retry_after=3600,
            )

        # Invalidate previous active challenges for this user
        StudentVerificationChallenge.objects.filter(
            user=locked_user,
            consumed_at__isnull=True,
            invalidated_at__isnull=True,
        ).update(invalidated_at=now)

        challenge = StudentVerificationChallenge.objects.create(
            user=locked_user,
            university=university,
            email=email,
            otp_hash=otp_hash,
            expires_at=now + timedelta(seconds=expiry_seconds),
            max_attempts=max_attempts,
            delivery_status=StudentVerificationChallenge.DeliveryStatus.PENDING,
            request_ip=client_ip,
        )

    # Phase 2: Send email outside DB transaction/locks
    subject, plain_text, html_message = build_verification_email_content(otp, expiry_seconds)
    try:
        send_email(
            subject=subject,
            recipient_email=email,
            message=plain_text,
            html_message=html_message,
        )
    except EmailServiceError as exc:
        StudentVerificationChallenge.objects.filter(pk=challenge.pk).update(
            delivery_status=StudentVerificationChallenge.DeliveryStatus.FAILED,
        )
        raise VerificationError(
            exc.message,
            code=exc.code,
            status_code=503,
        )

    StudentVerificationChallenge.objects.filter(pk=challenge.pk).update(
        delivery_status=StudentVerificationChallenge.DeliveryStatus.SENT,
    )

    return {
        'expires_in': expiry_seconds,
        'resend_after': cooldown_seconds,
    }


def verify_student_otp(user, raw_email, raw_otp, client_ip=None):
    """
    Verify a 6-digit OTP atomically using row-level locks, persisting failed attempts
    and enforcing single-use, ownership, expiry, and verification throttling.
    """
    if not user or not user.is_active:
        raise VerificationError('Account is inactive.', code='account_inactive', status_code=403)

    email = normalize_email_address(raw_email)
    otp = (raw_otp or '').strip() if isinstance(raw_otp, str) else ''
    if len(otp) != 6 or not otp.isdigit():
        raise VerificationError('Verification code must be a 6-digit number.', code='invalid_otp_format')

    throttle_window = getattr(settings, 'STUDENT_OTP_VERIFY_THROTTLE_WINDOW_SECONDS', 900)
    max_verify_user = getattr(settings, 'STUDENT_OTP_VERIFY_MAX_PER_USER_WINDOW', 15)
    max_verify_ip = getattr(settings, 'STUDENT_OTP_VERIFY_MAX_PER_IP_WINDOW', 30)

    failure_to_raise = None
    verified_user = None

    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)
        if not locked_user.is_active:
            raise VerificationError('Account is inactive.', code='account_inactive', status_code=403)

        if locked_user.is_student_verified:
            raise VerificationError('Your university email is already verified.', code='already_verified')

        now = timezone.now()
        window_start = now - timedelta(seconds=throttle_window)

        # Multi-process verification attempt throttling
        user_verify_count = VerificationAttemptLog.objects.filter(
            user=locked_user,
            created_at__gte=window_start,
        ).count()
        if user_verify_count >= max_verify_user:
            raise OTPRateLimitError(
                'Too many verification attempts. Please try again later.',
                code='verify_rate_limit_user',
                retry_after=throttle_window,
            )

        if client_ip:
            ip_verify_count = VerificationAttemptLog.objects.filter(
                ip_address=client_ip,
                created_at__gte=window_start,
            ).count()
            if ip_verify_count >= max_verify_ip:
                raise OTPRateLimitError(
                    'Too many verification attempts from this network. Please try again later.',
                    code='verify_rate_limit_ip',
                    retry_after=throttle_window,
                )

        VerificationAttemptLog.objects.create(user=locked_user, ip_address=client_ip)

        challenge = (
            StudentVerificationChallenge.objects
            .select_for_update()
            .select_related('university')
            .filter(
                user=locked_user,
                email=email,
                consumed_at__isnull=True,
                invalidated_at__isnull=True,
            )
            .order_by('-created_at')
            .first()
        )

        if not challenge:
            failure_to_raise = VerificationError(
                'No active verification code was found for this email. Please request a new code.',
                code='challenge_not_found',
            )
        elif challenge.delivery_status == StudentVerificationChallenge.DeliveryStatus.FAILED:
            failure_to_raise = VerificationError(
                'This verification code could not be delivered. Please request a new code.',
                code='delivery_failed',
            )
        elif challenge.expires_at <= now:
            failure_to_raise = VerificationError(
                'This verification code has expired. Please request a new code.',
                code='otp_expired',
            )
        elif challenge.attempts >= challenge.max_attempts:
            failure_to_raise = VerificationError(
                'Maximum incorrect attempts reached for this code. Please request a new code.',
                code='max_attempts_exceeded',
            )
        elif not check_password(f"{locked_user.pk}:{email}:{otp}", challenge.otp_hash):
            # Persist failed attempt counter even though validation fails
            challenge.attempts += 1
            challenge.save(update_fields=['attempts'])
            remaining = max(0, challenge.max_attempts - challenge.attempts)
            if remaining == 0:
                failure_to_raise = VerificationError(
                    'Incorrect verification code. Maximum attempts reached; please request a new code.',
                    code='max_attempts_exceeded',
                )
            else:
                failure_to_raise = VerificationError(
                    f'Incorrect verification code. {remaining} attempt(s) remaining.',
                    code='invalid_otp',
                )
        else:
            # Valid OTP: re-verify university, domain, and email uniqueness before marking verified
            domain = email.rsplit('@', 1)[1]
            domain_active = UniversityEmailDomain.objects.filter(
                university=challenge.university,
                domain=domain,
                is_active=True,
                university__is_active=True,
            ).exists()
            if not domain_active:
                failure_to_raise = VerificationError(
                    'This university or email domain is no longer active.',
                    code='invalid_university_domain',
                )
            elif User.objects.filter(university_email__iexact=email).exclude(pk=locked_user.pk).exists():
                failure_to_raise = VerificationError(
                    'This university email cannot be used for verification.',
                    code='university_email_unavailable',
                )
            else:
                try:
                    challenge.consumed_at = now
                    challenge.save(update_fields=['consumed_at'])

                    StudentVerificationChallenge.objects.filter(
                        user=locked_user,
                        consumed_at__isnull=True,
                        invalidated_at__isnull=True,
                    ).exclude(pk=challenge.pk).update(invalidated_at=now)

                    locked_user.university = challenge.university
                    locked_user.university_email = email
                    locked_user.is_student_verified = True
                    locked_user.student_verified_at = now
                    locked_user.save(
                        update_fields=[
                            'university',
                            'university_email',
                            'is_student_verified',
                            'student_verified_at',
                        ]
                    )
                    verified_user = locked_user
                except IntegrityError:
                    raise VerificationError(
                        'This university email cannot be used for verification.',
                        code='university_email_unavailable',
                    )

    if failure_to_raise is not None:
        raise failure_to_raise

    return verified_user


def revoke_student_verification(user):
    """
    Administrative helper to cleanly revoke a user's university verification
    and invalidate any active verification challenges.
    """
    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)
        now = timezone.now()
        locked_user.is_student_verified = False
        locked_user.student_verified_at = None
        locked_user.university = None
        locked_user.university_email = None
        locked_user.save(
            update_fields=[
                'is_student_verified',
                'student_verified_at',
                'university',
                'university_email',
            ]
        )
        StudentVerificationChallenge.objects.filter(
            user=locked_user,
            consumed_at__isnull=True,
            invalidated_at__isnull=True,
        ).update(invalidated_at=now)
        return locked_user
