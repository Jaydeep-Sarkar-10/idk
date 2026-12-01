from django.db import models
from django.conf import settings
from django.core.exceptions import ValidationError


class Conversation(models.Model):
    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='buyer_conversations'
    )
    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='seller_conversations'
    )
    listing = models.ForeignKey(
        'listings.Listing',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='conversations'
    )
    request = models.ForeignKey(
        'campus_requests.Request',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='conversations'
    )
    listing_title = models.CharField(max_length=255, null=True, blank=True)
    listing_image = models.URLField(max_length=500, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at']
        constraints = [
            models.CheckConstraint(
                condition=~models.Q(buyer=models.F('seller')),
                name='prevent_self_conversation'
            ),
            models.CheckConstraint(
                condition=~(models.Q(listing__isnull=False) & models.Q(request__isnull=False)),
                name='conversation_listing_xor_request'
            ),
            models.UniqueConstraint(
                fields=['buyer', 'seller', 'listing'],
                condition=models.Q(listing__isnull=False),
                name='unique_buyer_seller_listing',
            ),
            models.UniqueConstraint(
                fields=['buyer', 'seller', 'request'],
                condition=models.Q(request__isnull=False),
                name='unique_buyer_seller_request',
            ),
            models.UniqueConstraint(
                fields=['buyer', 'seller'],
                condition=models.Q(listing__isnull=True, request__isnull=True),
                name='unique_buyer_seller_generic',
            ),
        ]
        indexes = [
            models.Index(fields=['buyer', '-updated_at']),
            models.Index(fields=['seller', '-updated_at']),
            models.Index(fields=['listing']),
            models.Index(fields=['request']),
        ]

    def clean(self):
        super().clean()
        if self.buyer_id and self.seller_id and self.buyer_id == self.seller_id:
            raise ValidationError("A user cannot start a conversation with themselves.")
        if self.listing_id and self.request_id:
            raise ValidationError("A conversation cannot be associated with both a listing and a request.")
        if self.listing_id and self.seller_id and self.listing.seller_id != self.seller_id:
            raise ValidationError("Conversation seller must be the owner of the associated listing.")
        if self.request_id and self.buyer_id and self.request.user_id != self.buyer_id:
            raise ValidationError("Conversation buyer must be the owner of the associated request.")

    def save(self, *args, **kwargs):
        self.clean()
        super().save(*args, **kwargs)

    def is_participant(self, user):
        if not user or not user.is_authenticated:
            return False
        return self.buyer_id == user.id or self.seller_id == user.id

    def get_other_user(self, user):
        if not user or not user.is_authenticated:
            return None
        if self.buyer_id == user.id:
            return self.seller
        elif self.seller_id == user.id:
            return self.buyer
        return None

    def __str__(self):
        if self.listing_id:
            title = self.listing.title
        elif self.request_id:
            title = f"Request: {self.request.title}"
        else:
            title = self.listing_title or "General"
        return f"Conv #{self.id}: {self.buyer.username} & {self.seller.username} ({title})"


class Message(models.Model):
    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name='messages'
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='sent_messages'
    )
    content = models.TextField(max_length=2000)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']
        indexes = [
            models.Index(fields=['conversation', 'created_at']),
            models.Index(fields=['conversation', 'is_read']),
        ]

    def clean(self):
        super().clean()
        if not self.content or not self.content.strip():
            raise ValidationError("Message content cannot be empty.")
        if len(self.content) > 2000:
            raise ValidationError("Message content cannot exceed 2000 characters.")
        if self.conversation_id and not self.conversation.is_participant(self.sender):
            raise ValidationError("Sender is not a participant in this conversation.")

    def save(self, *args, **kwargs):
        self.clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Msg #{self.id} by {self.sender.username} in Conv #{self.conversation_id}"
