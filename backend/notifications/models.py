from django.conf import settings
from django.db import models


class Notification(models.Model):
    class NotificationType(models.TextChoices):
        NEW_MESSAGE = 'NEW_MESSAGE', 'New Message'
        CAMPUS_REQUEST_RESPONSE = 'CAMPUS_REQUEST_RESPONSE', 'Campus Request Response'
        WISHLIST_PRICE_DROP = 'WISHLIST_PRICE_DROP', 'Wishlist Price Drop'
        WISHLIST_LISTING_UNAVAILABLE = 'WISHLIST_LISTING_UNAVAILABLE', 'Wishlist Listing Unavailable'
        WISHLIST_LISTING_AVAILABLE = 'WISHLIST_LISTING_AVAILABLE', 'Wishlist Listing Available'

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='notifications',
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='triggered_notifications',
    )
    notification_type = models.CharField(
        max_length=40,
        choices=NotificationType.choices,
    )
    title = models.CharField(max_length=140)
    message = models.CharField(max_length=500)
    listing = models.ForeignKey(
        'listings.Listing',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='notifications',
    )
    conversation = models.ForeignKey(
        'chat.Conversation',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='notifications',
    )
    campus_request = models.ForeignKey(
        'campus_requests.Request',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='notifications',
    )
    group_key = models.CharField(max_length=120, blank=True, default='')
    group_count = models.PositiveIntegerField(default=1)
    dedup_key = models.CharField(max_length=160, null=True, blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-updated_at', '-id']
        indexes = [
            models.Index(fields=['recipient', '-updated_at', '-id'], name='notif_recip_updated_idx'),
            models.Index(fields=['recipient', 'is_read', '-updated_at'], name='notif_recip_read_idx'),
            models.Index(fields=['recipient', 'notification_type', '-updated_at'], name='notif_recip_type_idx'),
            models.Index(fields=['updated_at'], name='notif_updated_at_idx'),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(group_count__gte=1),
                name='notification_group_count_positive',
            ),
            models.UniqueConstraint(
                fields=['recipient', 'conversation'],
                condition=models.Q(
                    is_read=False,
                    conversation__isnull=False,
                    notification_type__in=['NEW_MESSAGE', 'CAMPUS_REQUEST_RESPONSE'],
                ),
                name='unique_unread_conv_notification_per_recipient',
            ),
            models.UniqueConstraint(
                fields=['recipient', 'dedup_key'],
                condition=models.Q(dedup_key__isnull=False),
                name='unique_notification_recipient_dedup_key',
            ),
        ]

    def __str__(self):
        return f"Notification #{self.id} ({self.notification_type}) -> User #{self.recipient_id}"
