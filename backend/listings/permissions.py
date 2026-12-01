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
