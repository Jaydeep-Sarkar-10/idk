from rest_framework import permissions


class IsActiveAuthenticatedUser(permissions.BasePermission):
    """
    Allows access to authenticated users with active accounts.
    Does not require university verification to inspect or manage own notifications.
    """

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(user and user.is_authenticated and user.is_active)
