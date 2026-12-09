from django.conf import settings
from django.core.checks import Warning, register, Tags


@register(Tags.security, deploy=True)
def check_legal_launch_readiness(app_configs, **kwargs):
    """
    Deployment-time readiness guard verifying that legal documents are approved and
    mandatory owner/support/grievance contact details are configured before production launch.
    """
    warnings = []

    if not getattr(settings, 'LEGAL_DOCUMENTS_APPROVED', False):
        warnings.append(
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
        warnings.append(
            Warning(
                f"Mandatory legal contact fields are not configured: {', '.join(missing)}.",
                hint='Set PLATFORM_OPERATOR_NAME, SUPPORT_EMAIL, PRIVACY_CONTACT_EMAIL, GRIEVANCE_CONTACT_NAME, GRIEVANCE_CONTACT_EMAIL, and PLATFORM_CONTACT_ADDRESS in environment variables before launch.',
                id='accounts.W002',
            )
        )

    return warnings
