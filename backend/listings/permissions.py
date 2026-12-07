from rest_framework import permissions


class IsSellerOrReadOnly(permissions.BasePermission):
    """
    Allows anyone to read active listings, but only the listing owner (seller)
    can modify or delete their own listing.
    """
    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        return request.user.is_authenticated and obj.seller_id == request.user.id


class IsActiveAuthenticatedUser(permissions.BasePermission):
    """
    Requires an authenticated, active user account without requiring university verification.
    """
    message = 'Account is inactive.'

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and getattr(request.user, 'is_active', False)
        )
