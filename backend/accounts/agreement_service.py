from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q
from rest_framework import serializers

from .legal_documents import (
    get_configured_contact_info,
    get_current_versions,
    get_document_definition,
)
from .models import LegalDocumentVersion, UserAgreement


def sync_legal_document_snapshot(document_type, version):
    """
    Ensures an immutable historical snapshot exists in PostgreSQL for `(document_type, version)`.
    Never overwrites a previously stored historical document snapshot's text or hash.
    """
    definition = get_document_definition(document_type, version)
    if not definition:
        return None

    existing = LegalDocumentVersion.objects.filter(
        document_type=definition['document_type'],
        version=definition['version'],
    ).first()
    if existing:
        return existing

    try:
        snapshot, _ = LegalDocumentVersion.objects.get_or_create(
            document_type=definition['document_type'],
            version=definition['version'],
            defaults={
                'title': definition['title'],
                'effective_date': definition['effective_date'],
                'publication_status': definition['publication_status'],
                'content_hash': definition['content_hash'],
                'content_snapshot': {
                    'summary_of_changes': definition['summary_of_changes'],
                    'sections': definition['sections'],
                },
            },
        )
        return snapshot
    except IntegrityError:
        return LegalDocumentVersion.objects.get(
            document_type=definition['document_type'],
            version=definition['version'],
        )


def get_current_legal_bundle(*, include_sections=True):
    versions = get_current_versions()
    terms_doc = get_document_definition('TERMS', versions['terms_version'])
    privacy_doc = get_document_definition('PRIVACY_POLICY', versions['privacy_policy_version'])
    contact = get_configured_contact_info()

    def _format_doc(doc):
        if not doc:
            return None
        base = {
            'document_type': doc['document_type'],
            'version': doc['version'],
            'title': doc['title'],
            'effective_date': doc['effective_date'],
            'publication_status': doc['publication_status'],
            'owner_approved': doc['owner_approved'],
            'summary_of_changes': doc['summary_of_changes'],
            'content_hash': doc['content_hash'],
        }
        if include_sections:
            base['sections'] = doc['sections']
        return base

    return {
        'terms_version': versions['terms_version'],
        'privacy_policy_version': versions['privacy_policy_version'],
        'is_draft': not bool(getattr(settings, 'LEGAL_DOCUMENTS_APPROVED', False)),
        'enforce_existing_users': bool(getattr(settings, 'LEGAL_ENFORCE_EXISTING_USERS', True)),
        'contact': contact,
        'terms': _format_doc(terms_doc),
        'privacy_policy': _format_doc(privacy_doc),
    }


def get_user_agreement_status(user):
    versions = get_current_versions()
    terms_version = versions['terms_version']
    privacy_version = versions['privacy_policy_version']
    terms_def = get_document_definition(UserAgreement.DocumentType.TERMS, terms_version)
    privacy_def = get_document_definition(UserAgreement.DocumentType.PRIVACY_POLICY, privacy_version)

    if not user or not getattr(user, 'is_authenticated', False):
        return {
            'terms_accepted': False,
            'terms_accepted_version': None,
            'terms_accepted_at': None,
            'privacy_acknowledged': False,
            'privacy_acknowledged_version': None,
            'privacy_acknowledged_at': None,
            'current_terms_version': terms_version,
            'current_privacy_policy_version': privacy_version,
            'requires_acceptance': False,
        }

    records = list(
        UserAgreement.objects.select_related('document_snapshot')
        .filter(user_id=user.pk)
        .filter(
            Q(
                document_type=UserAgreement.DocumentType.TERMS,
                document_version=terms_version,
                action=UserAgreement.Action.ACCEPTED,
                document_content_hash=terms_def['content_hash'] if terms_def else '',
                document_snapshot__publication_status=(
                    terms_def['publication_status'] if terms_def else LegalDocumentVersion.PublicationStatus.DRAFT
                ),
            )
            | Q(
                document_type=UserAgreement.DocumentType.PRIVACY_POLICY,
                document_version=privacy_version,
                action=UserAgreement.Action.ACKNOWLEDGED,
                document_content_hash=privacy_def['content_hash'] if privacy_def else '',
                document_snapshot__publication_status=(
                    privacy_def['publication_status'] if privacy_def else LegalDocumentVersion.PublicationStatus.DRAFT
                ),
            )
        )
    )

    terms_row = next(
        (r for r in records if r.document_type == UserAgreement.DocumentType.TERMS),
        None,
    )
    privacy_row = next(
        (r for r in records if r.document_type == UserAgreement.DocumentType.PRIVACY_POLICY),
        None,
    )

    terms_accepted = terms_row is not None
    privacy_acknowledged = privacy_row is not None
    requires_acceptance = bool(
        getattr(settings, 'LEGAL_ENFORCE_EXISTING_USERS', True)
        and (not terms_accepted or not privacy_acknowledged)
    )

    return {
        'terms_accepted': terms_accepted,
        'terms_accepted_version': terms_row.document_version if terms_row else None,
        'terms_accepted_at': terms_row.recorded_at.isoformat() if terms_row else None,
        'privacy_acknowledged': privacy_acknowledged,
        'privacy_acknowledged_version': privacy_row.document_version if privacy_row else None,
        'privacy_acknowledged_at': privacy_row.recorded_at.isoformat() if privacy_row else None,
        'current_terms_version': terms_version,
        'current_privacy_policy_version': privacy_version,
        'requires_acceptance': requires_acceptance,
    }


def has_accepted_current_legal_agreements(user):
    """
    Authoritative database-backed check verifying whether an active user has accepted
    the current Terms of Service and acknowledged the current Privacy Policy.
    """
    if not user or not getattr(user, 'is_authenticated', False) or not getattr(user, 'is_active', False):
        return False

    if not getattr(settings, 'LEGAL_ENFORCE_EXISTING_USERS', True):
        return True

    versions = get_current_versions()
    terms_def = get_document_definition(UserAgreement.DocumentType.TERMS, versions['terms_version'])
    privacy_def = get_document_definition(
        UserAgreement.DocumentType.PRIVACY_POLICY,
        versions['privacy_policy_version'],
    )
    if not terms_def or not privacy_def:
        return False

    matched_count = (
        UserAgreement.objects.filter(user_id=user.pk)
        .filter(
            Q(
                document_type=UserAgreement.DocumentType.TERMS,
                document_version=versions['terms_version'],
                action=UserAgreement.Action.ACCEPTED,
                document_content_hash=terms_def['content_hash'],
                document_snapshot__publication_status=terms_def['publication_status'],
            )
            | Q(
                document_type=UserAgreement.DocumentType.PRIVACY_POLICY,
                document_version=versions['privacy_policy_version'],
                action=UserAgreement.Action.ACKNOWLEDGED,
                document_content_hash=privacy_def['content_hash'],
                document_snapshot__publication_status=privacy_def['publication_status'],
            )
        )
        .count()
    )
    return matched_count == 2


def validate_agreement_payload(data, *, enforce_all=True):
    """
    Validates submitted agreement flags and versions against backend current versions.
    Returns normalized `(terms_version, privacy_policy_version)` when valid.
    """
    versions = get_current_versions()
    current_terms = versions['terms_version']
    current_privacy = versions['privacy_policy_version']

    accept_terms = data.get('accept_terms')
    acknowledge_privacy = data.get('acknowledge_privacy')
    submitted_terms_ver = str(data.get('terms_version') or '').strip()
    submitted_privacy_ver = str(data.get('privacy_policy_version') or '').strip()

    errors = {}
    if enforce_all:
        if accept_terms is not True:
            errors['accept_terms'] = 'You must agree to the Terms of Service.'
        if acknowledge_privacy is not True:
            errors['acknowledge_privacy'] = 'You must acknowledge that you have read the Privacy Policy.'
        if not submitted_terms_ver or submitted_terms_ver != current_terms:
            errors['terms_version'] = (
                f'Unsupported or outdated Terms version. Current version is {current_terms}.'
            )
        if not submitted_privacy_ver or submitted_privacy_ver != current_privacy:
            errors['privacy_policy_version'] = (
                f'Unsupported or outdated Privacy Policy version. Current version is {current_privacy}.'
            )

    if errors:
        raise serializers.ValidationError(errors, code='legal_agreement_required')

    return current_terms, current_privacy


def has_valid_inline_agreements(data):
    """
    Non-raising check used by GoogleLoginView before creating a new Django account.
    Returns `(is_valid: bool, errors: dict)`.
    """
    try:
        validate_agreement_payload(data, enforce_all=True)
        return True, {}
    except serializers.ValidationError as exc:
        return False, exc.detail


def record_user_agreements(user):
    """
    Idempotently records acceptance of the current Terms of Service and acknowledgment of
    the current Privacy Policy for `user` inside a single atomic transaction, preserving
    any earlier version records and never incrementing `user.auth_version`.
    """
    versions = get_current_versions()
    terms_version = versions['terms_version']
    privacy_version = versions['privacy_policy_version']

    with transaction.atomic():
        terms_snapshot = sync_legal_document_snapshot(
            UserAgreement.DocumentType.TERMS,
            terms_version,
        )
        privacy_snapshot = sync_legal_document_snapshot(
            UserAgreement.DocumentType.PRIVACY_POLICY,
            privacy_version,
        )

        if not terms_snapshot or not privacy_snapshot:
            raise ValueError('Configured legal document version does not exist in registry.')

        for doc_type, doc_ver, action, snapshot in (
            (
                UserAgreement.DocumentType.TERMS,
                terms_version,
                UserAgreement.Action.ACCEPTED,
                terms_snapshot,
            ),
            (
                UserAgreement.DocumentType.PRIVACY_POLICY,
                privacy_version,
                UserAgreement.Action.ACKNOWLEDGED,
                privacy_snapshot,
            ),
        ):
            try:
                UserAgreement.objects.get_or_create(
                    user_id=user.pk,
                    document_type=doc_type,
                    document_version=doc_ver,
                    action=action,
                    defaults={
                        'document_snapshot': snapshot,
                        'document_content_hash': snapshot.content_hash,
                    },
                )
            except IntegrityError:
                pass

    return get_user_agreement_status(user)
