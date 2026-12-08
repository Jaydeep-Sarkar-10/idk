from rest_framework import serializers
from listings.wishlist_service import is_listing_publicly_available
from .models import Notification

MESSAGE_TYPES = {
    Notification.NotificationType.NEW_MESSAGE,
    Notification.NotificationType.CAMPUS_REQUEST_RESPONSE,
}
MARKETPLACE_TYPES = {
    Notification.NotificationType.WISHLIST_PRICE_DROP,
    Notification.NotificationType.WISHLIST_LISTING_UNAVAILABLE,
    Notification.NotificationType.WISHLIST_LISTING_AVAILABLE,
}


class NotificationSerializer(serializers.ModelSerializer):
    """
    Strictly allowlisted Notification serializer.
    Computes internal navigation target and availability dynamically from current DB state
    using select_related links without leaking restricted listings, private chat text, or user PII.
    """
    category = serializers.SerializerMethodField()
    target_url = serializers.SerializerMethodField()
    related_available = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = (
            'id',
            'notification_type',
            'category',
            'title',
            'message',
            'is_read',
            'read_at',
            'created_at',
            'updated_at',
            'group_count',
            'listing_id',
            'conversation_id',
            'campus_request_id',
            'target_url',
            'related_available',
        )
        read_only_fields = fields

    def get_category(self, obj):
        if obj.notification_type in MESSAGE_TYPES:
            return 'messages'
        return 'marketplace'

    def _resolve_navigation(self, obj):
        if obj.notification_type in MESSAGE_TYPES:
            conv = getattr(obj, 'conversation', None)
            if not conv or obj.recipient_id not in (conv.buyer_id, conv.seller_id):
                return None, False
            return f'/chat?conv={conv.id}', True

        if obj.notification_type == Notification.NotificationType.WISHLIST_LISTING_UNAVAILABLE:
            listing = getattr(obj, 'listing', None)
            if is_listing_publicly_available(listing):
                return f'/product/{listing.id}', True
            return '/wishlist', bool(listing)

        if obj.notification_type in (
            Notification.NotificationType.WISHLIST_PRICE_DROP,
            Notification.NotificationType.WISHLIST_LISTING_AVAILABLE,
        ):
            listing = getattr(obj, 'listing', None)
            if is_listing_publicly_available(listing):
                return f'/product/{listing.id}', True
            return '/wishlist', False

        return '/notifications', True

    def get_target_url(self, obj):
        target_url, _ = self._resolve_navigation(obj)
        return target_url

    def get_related_available(self, obj):
        _, is_available = self._resolve_navigation(obj)
        return is_available
