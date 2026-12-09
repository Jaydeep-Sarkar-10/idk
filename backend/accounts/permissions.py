from django.contrib.auth import get_user_model
from rest_framework import permissions

from .agreement_service import has_accepted_current_legal_agreements
from .legal_documents import get_current_versions

User = get_user_model()


class IsVerifiedStudent(permissions.BasePermission):
    """
    Requires the authenticated user to be active and have a verified university email
    enforced directly against the database (not JWT claims).
    """

    message = {
        'code': 'student_verification_required',
        'detail': 'Please verify your university email to continue.',
    }

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated or not user.is_active:
            return False

        return User.objects.filter(
            pk=user.pk,
            is_active=True,
            is_student_verified=True,
            university__is_active=True,
        ).exists()


class HasAcceptedCurrentLegalAgreements(permissions.BasePermission):
    """
    Enforces that the active authenticated user has accepted the current Terms of Service
    and acknowledged the current Privacy Policy in PostgreSQL.
    """

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated or not user.is_active:
            return False

        if has_accepted_current_legal_agreements(user):
            return True

        versions = get_current_versions()
        self.message = {
            'code': 'legal_agreement_required',
            'detail': 'Please review and accept the current Terms of Service and Privacy Policy to continue.',
            'terms_version': versions['terms_version'],
            'privacy_policy_version': versions['privacy_policy_version'],
        }
        return False
