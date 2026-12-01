from rest_framework import permissions


class IsRequestOwnerOrReadOnly(permissions.BasePermission):
    """
    Allows anyone permitted to read requests, while only the request owner
    can update or delete their own request.
    """
    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        return request.user.is_authenticated and obj.user_id == request.user.id
