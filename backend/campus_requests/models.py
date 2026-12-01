from decimal import Decimal
from django.db import models
from django.conf import settings
from django.core.exceptions import ValidationError
from config.constants import CAMPUS_CATEGORY_CHOICES


class Request(models.Model):
    class Status(models.TextChoices):
        OPEN = 'OPEN', 'Open'
        FULFILLED = 'FULFILLED', 'Fulfilled'
        CLOSED = 'CLOSED', 'Closed'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='campus_requests'
    )
    title = models.CharField(max_length=255)
    description = models.TextField()
    category = models.CharField(
        max_length=100,
        choices=CAMPUS_CATEGORY_CHOICES
    )
    min_budget = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True
    )
    max_budget = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True
    )
    status = models.CharField(
        max_length=15,
        choices=Status.choices,
        default=Status.OPEN
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', '-created_at']),
            models.Index(fields=['category', 'status']),
            models.Index(fields=['user', '-created_at']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(min_budget__isnull=True) | models.Q(min_budget__gte=Decimal('0.00')),
                name='request_min_budget_non_negative'
            ),
            models.CheckConstraint(
                condition=models.Q(max_budget__isnull=True) | models.Q(max_budget__gte=Decimal('0.00')),
                name='request_max_budget_non_negative'
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(min_budget__isnull=True)
                    | models.Q(max_budget__isnull=True)
                    | models.Q(min_budget__lte=models.F('max_budget'))
                ),
                name='request_min_lte_max_budget'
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

        if self.min_budget is not None and self.min_budget < Decimal('0.00'):
            errors['min_budget'] = 'Minimum budget cannot be negative.'
        if self.max_budget is not None and self.max_budget < Decimal('0.00'):
            errors['max_budget'] = 'Maximum budget cannot be negative.'
        if (
            self.min_budget is not None
            and self.max_budget is not None
            and self.min_budget > self.max_budget
        ):
            errors['min_budget'] = 'Minimum budget cannot exceed maximum budget.'

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.title} ({self.status}) - {self.user.username}"
