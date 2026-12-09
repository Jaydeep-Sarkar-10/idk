from django.conf import settings
from django.core.checks import Error, Warning, register, Tags
from django.core.exceptions import ImproperlyConfigured


def check_production_configuration(*, strict_errors=True):
    """
    Inspects critical security, infrastructure, and legal readiness settings for non-debug deployment.
    """
    issues = []
    secret_key = (getattr(settings, 'SECRET_KEY', '') or '').strip()
    if (
        not secret_key
        or secret_key.startswith('django-insecure-')
        or len(secret_key) < 50
        or len(set(secret_key)) < 5
    ):
        cls = Error if strict_errors else Warning
        issues.append(
            cls(
                'SECRET_KEY uses a weak or insecure fallback value.',
                hint='Generate a unique 50+ character cryptographic SECRET_KEY in environment variables.',
                id='accounts.E001',
            )
        )

    allowed_hosts = [h.strip() for h in (getattr(settings, 'ALLOWED_HOSTS', []) or []) if h.strip()]
    if not allowed_hosts or '*' in allowed_hosts:
        cls = Error if strict_errors else Warning
        issues.append(
            cls(
                'ALLOWED_HOSTS is empty or contains wildcard "*" in production configuration.',
                hint='Set ALLOWED_HOSTS explicitly to your verified API domain names.',
                id='accounts.E002',
            )
        )

    cors_origins = getattr(settings, 'CORS_ALLOWED_ORIGINS', []) or []
    csrf_origins = getattr(settings, 'CSRF_TRUSTED_ORIGINS', []) or []
    if not cors_origins or any(not str(o).lower().startswith('https://') for o in cors_origins + csrf_origins):
        issues.append(
            Warning(
                'CORS_ALLOWED_ORIGINS / CSRF_TRUSTED_ORIGINS should use explicit https:// origins in production.',
                hint='Set CORS_ALLOWED_ORIGINS and CSRF_TRUSTED_ORIGINS to your HTTPS frontend domain(s).',
                id='accounts.W003',
            )
        )

    cache_backend = (
        getattr(settings, 'CACHES', {}).get('default', {}).get('BACKEND', '')
    )
    if (
        'LocMemCache' in cache_backend
        and not getattr(settings, 'ALLOW_LOCMEM_CACHE_IN_PROD', False)
    ):
        issues.append(
            Warning(
                'LocMemCache is active. Multi-worker production requires a shared Redis cache for WebSocket tickets and distributed throttling.',
                hint='Set CACHE_BACKEND=redis and REDIS_URL in environment variables.',
                id='accounts.W004',
            )
        )

    return issues


@register(Tags.security, deploy=True)
def check_legal_launch_readiness(app_configs, **kwargs):
    """
    Deployment-time readiness guard ensuring draft legal documents and placeholder
    contact info cannot silently ship to production without explicit owner/counsel sign-off.
    """
    issues = []

    if not getattr(settings, 'LEGAL_DOCUMENTS_APPROVED', False):
        issues.append(
            Warning(
                'LEGAL_DOCUMENTS_APPROVED is False. Privacy Policy and Terms of Service are still marked as unapproved drafts.',
                hint='Have qualified legal counsel and the platform owner review and approve both legal documents, then set LEGAL_DOCUMENTS_APPROVED=True.',
                id='accounts.W001',
            )
        )

    required_contact_settings = [
        ('PLATFORM_OPERATOR_NAME', 'Platform operator legal name'),
        ('SUPPORT_EMAIL', 'Support email address'),
        ('PRIVACY_CONTACT_EMAIL', 'Privacy contact email address'),
        ('GRIEVANCE_CONTACT_NAME', 'Grievance officer / designated contact name'),
        ('GRIEVANCE_CONTACT_EMAIL', 'Grievance contact email address'),
        ('PLATFORM_CONTACT_ADDRESS', 'Business / correspondence address'),
    ]
    missing = [
        label
        for setting_name, label in required_contact_settings
        if not getattr(settings, setting_name, '').strip()
    ]
    if missing:
        issues.append(
            Warning(
                f"Mandatory legal contact fields are not configured: {', '.join(missing)}.",
                hint='Set PLATFORM_OPERATOR_NAME, SUPPORT_EMAIL, PRIVACY_CONTACT_EMAIL, GRIEVANCE_CONTACT_NAME, GRIEVANCE_CONTACT_EMAIL, and PLATFORM_CONTACT_ADDRESS in environment variables before launch.',
                id='accounts.W002',
            )
        )

    return issues


@register(Tags.security, deploy=True)
def check_security_launch_readiness(app_configs, **kwargs):
    """
    Deployment-time guard verifying strong secrets, host restrictions,
    HTTPS origins, and shared Redis cache readiness.
    """
    return check_production_configuration(strict_errors=not getattr(settings, 'DEBUG', True))


def validate_production_configuration():
    """
    Explicit fail-fast validator callable on production startup when DEBUG=False.
    """
    if getattr(settings, 'DEBUG', True):
        return []
    errors = [i for i in check_production_configuration(strict_errors=True) if isinstance(i, Error)]
    if errors:
        raise ImproperlyConfigured('; '.join(e.msg for e in errors))
    return []
