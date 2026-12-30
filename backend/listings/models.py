import uuid
from decimal import Decimal
from django.db import models
from django.conf import settings
from django.core.exceptions import ValidationError


def listing_image_upload_path(instance, filename):
    return f"listings/{uuid.uuid4().hex}.webp"


class Listing(models.Model):
    class ListingType(models.TextChoices):
        SELL = 'SELL', 'Sell'
        RENT = 'RENT', 'Rent'

    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Active'
        SOLD = 'SOLD', 'Sold'
        RENTED = 'RENTED', 'Rented'
        INACTIVE = 'INACTIVE', 'Inactive'

    class Condition(models.TextChoices):
        NEW = 'NEW', 'New'
        LIKE_NEW = 'LIKE_NEW', 'Like new'
        GOOD = 'GOOD', 'Good'
        FAIR = 'FAIR', 'Fair'

    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='listings'
    )
    title = models.CharField(max_length=255)
    description = models.TextField()
    category = models.CharField(max_length=100)
    condition = models.CharField(
        max_length=20,
        choices=Condition.choices,
        blank=True,
        default='',
    )
    pickup_location = models.CharField(
        max_length=120,
        blank=True,
        default='',
    )
    listing_type = models.CharField(
        max_length=10,
        choices=ListingType.choices
    )
    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True
    )
    rental_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True
    )
    security_deposit = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True
    )
    status = models.CharField(
        max_length=15,
        choices=Status.choices,
        default=Status.ACTIVE
    )
    show_phone_number = models.BooleanField(default=False)
    image = models.ImageField(
        upload_to=listing_image_upload_path,
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', '-created_at']),
            models.Index(fields=['category', 'status']),
            models.Index(fields=['listing_type', 'status']),
            models.Index(fields=['seller', '-created_at']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(price__isnull=True) | models.Q(price__gte=Decimal('0.00')),
                name='listing_price_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(rental_price__isnull=True) | models.Q(rental_price__gte=Decimal('0.00')),
                name='listing_rental_price_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(security_deposit__isnull=True) | models.Q(security_deposit__gte=Decimal('0.00')),
                name='listing_security_deposit_non_negative'
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        if not self.title or not self.title.strip():
            errors['title'] = 'Title cannot be empty.'
        if not self.description or not self.description.strip():
            errors['description'] = 'Description cannot be empty.'
        if not self.category or not self.category.strip():
            errors['category'] = 'Category is required.'
        if self.pickup_location:
            self.pickup_location = self.pickup_location.strip()

        if self.listing_type == self.ListingType.SELL:
            if self.price is None:
                errors['price'] = 'Selling price is required for SELL listings.'
            elif self.price <= Decimal('0.00'):
                errors['price'] = 'Selling price must be greater than zero and cannot be negative.'
            self.rental_price = None
            self.security_deposit = None
        elif self.listing_type == self.ListingType.RENT:
            if self.rental_price is None:
                errors['rental_price'] = 'Daily rental price is required for RENT listings.'
            elif self.rental_price <= Decimal('0.00'):
                errors['rental_price'] = 'Rental price must be greater than zero and cannot be negative.'

            if self.security_deposit is None:
                errors['security_deposit'] = 'Security deposit is required for RENT listings.'
            elif self.security_deposit < Decimal('0.00'):
                errors['security_deposit'] = 'Security deposit cannot be negative.'
            self.price = None
        else:
            errors['listing_type'] = 'Listing type must be either SELL or RENT.'

        if self.listing_type == self.ListingType.SELL and self.status == self.Status.RENTED:
            errors['status'] = 'SELL listings cannot be marked as RENTED.'
        elif self.listing_type == self.ListingType.RENT and self.status == self.Status.SOLD:
            errors['status'] = 'RENT listings cannot be marked as SOLD.'

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.title} ({self.listing_type}) - {self.seller.username}"


class ContactRevealLog(models.Model):
    """
    Minimal audit log recording authorized disclosures of seller phone numbers.
    Never stores the phone number or university email addresses.
    """
    viewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='contact_reveals_viewed',
    )
    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='contact_reveals_received',
    )
    listing = models.ForeignKey(
        Listing,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='contact_reveal_logs',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['viewer', '-created_at']),
            models.Index(fields=['viewer', 'seller', '-created_at']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"ContactReveal #{self.id}: viewer={self.viewer_id} listing={self.listing_id}"


class ContactAttemptLog(models.Model):
    """
    Rate-limit accounting log for contact reveal attempts (including denied/repeated attempts)
    across multi-process PostgreSQL workers without storing personal phone numbers or emails.
    """
    viewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='contact_attempt_logs',
    )
    request_ip = models.GenericIPAddressField(null=True, blank=True)
    was_disclosed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['viewer', '-created_at']),
            models.Index(fields=['request_ip', '-created_at']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"ContactAttempt #{self.id}: viewer={self.viewer_id} disclosed={self.was_disclosed}"


class ImageUploadAttemptLog(models.Model):
    """
    PostgreSQL rolling-window rate-limit log for listing image uploads/replacements.
    Independent of OTP email and phone contact reveal quotas.
    """
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='image_upload_attempt_logs',
    )
    listing = models.ForeignKey(
        Listing,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='image_upload_attempt_logs',
    )
    request_ip = models.GenericIPAddressField(null=True, blank=True)
    was_accepted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user', '-created_at']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"ImageUploadAttempt #{self.id}: user={self.user_id} accepted={self.was_accepted}"


class Wishlist(models.Model):
    """
    Persistent per-user saved listing relationship.
    Does not duplicate listing attributes; deleting a user or listing cascades cleanup.
    """
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='wishlist_items',
    )
    listing = models.ForeignKey(
        Listing,
        on_delete=models.CASCADE,
        related_name='wishlist_entries',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'listing'],
                name='unique_user_wishlist_listing',
            ),
        ]
        indexes = [
            models.Index(fields=['user', '-created_at']),
        ]

    def __str__(self):
        return f"Wishlist #{self.id}: user={self.user_id} listing={self.listing_id}"
