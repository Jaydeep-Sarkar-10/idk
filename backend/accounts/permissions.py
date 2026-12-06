from django.contrib.auth import get_user_model
from rest_framework import permissions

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
        ).exists()
