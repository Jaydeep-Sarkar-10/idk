from decimal import Decimal
from django.db import models
from django.conf import settings
from django.core.exceptions import ValidationError


class Listing(models.Model):
    class ListingType(models.TextChoices):
        SELL = 'SELL', 'Sell'
        RENT = 'RENT', 'Rent'

    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Active'
        SOLD = 'SOLD', 'Sold'
        RENTED = 'RENTED', 'Rented'
        INACTIVE = 'INACTIVE', 'Inactive'

    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='listings'
    )
    title = models.CharField(max_length=255)
    description = models.TextField()
    category = models.CharField(max_length=100)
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

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.title} ({self.listing_type}) - {self.seller.username}"
