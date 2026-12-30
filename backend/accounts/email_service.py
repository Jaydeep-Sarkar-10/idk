import logging
import smtplib
import socket
from collections.abc import Sequence

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.mail import EmailMultiAlternatives
from django.core.validators import validate_email

logger = logging.getLogger(__name__)

SMTP_BACKEND_PATH = 'django.core.mail.backends.smtp.EmailBackend'


class EmailServiceError(Exception):
    """Base exception for CUmarketplace email delivery errors."""

    def __init__(self, message, code='email_error'):
        super().__init__(message)
        self.message = message
        self.code = code


class EmailConfigurationError(EmailServiceError):
    """Raised when required email backend or SMTP settings are missing or invalid."""

    def __init__(self, message, code='email_not_configured'):
        super().__init__(message, code=code)


class EmailDeliveryError(EmailServiceError):
    """Raised when an email fails validation or SMTP delivery."""


def validate_email_configuration(using='default'):
    """
    Validate that the selected Django mailer is properly configured.
    Never falls back silently to the console backend when SMTP is selected.
    """
    mailers = getattr(settings, 'MAILERS', {})
    if using not in mailers:
        raise EmailConfigurationError(
            'Requested email mailer configuration was not found.',
            code='mailer_not_found',
        )

    config = mailers[using]
    backend = config.get('BACKEND', '')
    if backend != SMTP_BACKEND_PATH:
        return

    options = config.get('OPTIONS', {})
    host = (options.get('host') or '').strip()
    port = options.get('port')
    username = (options.get('username') or '').strip()
    password = options.get('password') or ''
    use_tls = bool(options.get('use_tls', False))
    use_ssl = bool(options.get('use_ssl', False))

    if not host or not port:
        raise EmailConfigurationError(
            'SMTP email host and port are not configured.',
            code='smtp_host_missing',
        )

    if use_tls and use_ssl:
        raise EmailConfigurationError(
            'SMTP configuration error: TLS and SSL cannot both be enabled.',
            code='smtp_tls_ssl_conflict',
        )

    if not username or not password:
        raise EmailConfigurationError(
            'SMTP email credentials are missing. Configure EMAIL_HOST_USER and EMAIL_HOST_PASSWORD.',
            code='smtp_credentials_missing',
        )


def _normalize_recipients(recipient_email):
    if isinstance(recipient_email, str):
        recipients = [recipient_email.strip()]
    elif isinstance(recipient_email, Sequence):
        recipients = [str(addr).strip() for addr in recipient_email if str(addr).strip()]
    else:
        recipients = []

    if not recipients:
        raise EmailDeliveryError('At least one valid recipient email address is required.', code='invalid_recipient')

    for addr in recipients:
        try:
            validate_email(addr)
        except ValidationError:
            raise EmailDeliveryError('Invalid recipient email address.', code='invalid_recipient')

    return recipients


def send_email(
    *,
    subject,
    recipient_email,
    message,
    html_message=None,
    from_email=None,
    using='default',
):
    """
    Send a transactional email via the configured Django mailer.

    Designed for reuse across future OTP verification, password resets,
    security alerts, and marketplace/request notifications.
    """
    clean_subject = (subject or '').strip()
    clean_message = (message or '').strip()

    if not clean_subject:
        raise EmailDeliveryError('Email subject cannot be empty.', code='invalid_subject')
    if not clean_message:
        raise EmailDeliveryError('Email message body cannot be empty.', code='invalid_message')

    recipients = _normalize_recipients(recipient_email)
    validate_email_configuration(using=using)

    sender = from_email or settings.DEFAULT_FROM_EMAIL
    email = EmailMultiAlternatives(
        subject=clean_subject,
        body=clean_message,
        from_email=sender,
        to=recipients,
    )
    if html_message:
        email.attach_alternative(html_message, 'text/html')

    try:
        return email.send(using=using)
    except smtplib.SMTPAuthenticationError:
        logger.warning('SMTP authentication failed while sending email.')
        raise EmailDeliveryError(
            'Email service authentication failed. Please check server email configuration.',
            code='smtp_auth_failed',
        )
    except smtplib.SMTPRecipientsRefused:
        logger.warning('SMTP server refused recipient address.')
        raise EmailDeliveryError(
            'The recipient email address could not receive messages.',
            code='smtp_recipient_refused',
        )
    except smtplib.SMTPSenderRefused:
        logger.warning('SMTP server refused sender address.')
        raise EmailDeliveryError(
            'Email sender address was rejected by the mail server.',
            code='smtp_sender_refused',
        )
    except smtplib.SMTPDataError:
        logger.warning('SMTP server rejected message data or sending quota reached.')
        raise EmailDeliveryError(
            'Email could not be delivered due to mail server restrictions or rate limits.',
            code='smtp_data_error',
        )
    except (TimeoutError, socket.timeout):
        logger.warning('SMTP connection timed out.')
        raise EmailDeliveryError(
            'Email server connection timed out. Please try again shortly.',
            code='smtp_timeout',
        )
    except (smtplib.SMTPException, OSError):
        logger.warning('SMTP network or protocol failure while sending email.')
        raise EmailDeliveryError(
            'Unable to reach the email server right now. Please try again later.',
            code='smtp_connection_error',
        )
