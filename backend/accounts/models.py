from django.apps import apps
from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.exceptions import ValidationError
from django.db import models, transaction
from django.db.models.functions import Lower
from django.utils import timezone


class University(models.Model):
    name = models.CharField(max_length=255, unique=True)
    slug = models.SlugField(max_length=255, unique=True)
    city = models.CharField(max_length=120)
    state = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = 'Universities'
        ordering = ['name']
        indexes = [
            models.Index(fields=['is_active', 'name']),
        ]

    def __str__(self):
        return self.name


class UniversityEmailDomain(models.Model):
    university = models.ForeignKey(
        University,
        on_delete=models.CASCADE,
        related_name='email_domains',
    )
    domain = models.CharField(max_length=255, unique=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['domain']
        constraints = [
            models.UniqueConstraint(
                Lower('domain'),
                name='unique_lower_university_domain',
            ),
        ]
        indexes = [
            models.Index(fields=['domain', 'is_active']),
        ]

    def clean(self):
        super().clean()
        if self.domain:
            self.domain = self.domain.strip().lower().lstrip('@')
        if not self.domain or '.' not in self.domain:
            raise ValidationError({'domain': 'Enter a valid email domain (e.g. cuchd.in).'})

    def save(self, *args, **kwargs):
        self.clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.domain} ({self.university.name})"


class UserManager(BaseUserManager):
    def create_user(self, email, username, mobile_number=None, password=None, **extra_fields):
        if not email:
            raise ValueError('Users must have an email address')
        if not username:
            raise ValueError('Users must have a username')

        email = self.normalize_email(email)
        user = self.model(
            email=email,
            username=username,
            mobile_number=mobile_number,
            **extra_fields
        )
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, username, mobile_number, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('is_active', True)

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')

        return self.create_user(email, username, mobile_number, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    username = models.CharField(max_length=150, unique=True)
    email = models.EmailField(unique=True, max_length=255)
    mobile_number = models.CharField(max_length=15, unique=True, null=True, blank=True)
    firebase_uid = models.CharField(max_length=255, unique=True, null=True, blank=True)

    university = models.ForeignKey(
        University,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='students',
    )
    university_email = models.EmailField(max_length=255, unique=True, null=True, blank=True)
    is_student_verified = models.BooleanField(default=False)
    student_verified_at = models.DateTimeField(null=True, blank=True)

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    auth_version = models.PositiveIntegerField(default=1)
    date_joined = models.DateTimeField(default=timezone.now)
    last_login = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['username', 'mobile_number']

    class Meta:
        constraints = [
            models.UniqueConstraint(
                Lower('email'),
                name='unique_lower_account_email',
            ),
            models.UniqueConstraint(
                Lower('university_email'),
                condition=models.Q(university_email__isnull=False),
                name='unique_lower_university_email',
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(is_student_verified=False)
                    | (
                        models.Q(university__isnull=False)
                        & models.Q(university_email__isnull=False)
                        & models.Q(student_verified_at__isnull=False)
                    )
                ),
                name='verified_student_requires_university_and_email',
            ),
        ]

    def clean(self):
        super().clean()
        if self.university_email is not None:
            cleaned = self.university_email.strip().lower()
            self.university_email = cleaned or None
        if self.mobile_number is not None:
            cleaned_mobile = self.mobile_number.strip()
            self.mobile_number = cleaned_mobile or None

    def save(self, *args, **kwargs):
        if self.university_email is not None:
            cleaned = self.university_email.strip().lower()
            self.university_email = cleaned or None
        if self.mobile_number is not None:
            cleaned_mobile = self.mobile_number.strip()
            self.mobile_number = cleaned_mobile or None

        update_fields = kwargs.get('update_fields')
        should_check_mobile = bool(self.pk) and (
            update_fields is None or 'mobile_number' in update_fields
        )
        if should_check_mobile:
            with transaction.atomic():
                old_mobile = (
                    User.objects.select_for_update()
                    .filter(pk=self.pk)
                    .values_list('mobile_number', flat=True)
                    .first()
                )
                super().save(*args, **kwargs)
                if (old_mobile or None) != (self.mobile_number or None):
                    Listing = apps.get_model('listings', 'Listing')
                    Listing.objects.filter(
                        seller_id=self.pk,
                        show_phone_number=True,
                    ).update(show_phone_number=False)
        else:
            super().save(*args, **kwargs)

    def __str__(self):
        return self.email


class StudentVerificationChallenge(models.Model):
    class DeliveryStatus(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        SENT = 'SENT', 'Sent'
        FAILED = 'FAILED', 'Failed'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='verification_challenges',
    )
    university = models.ForeignKey(
        University,
        on_delete=models.PROTECT,
        related_name='verification_challenges',
    )
    email = models.EmailField(max_length=255)
    otp_hash = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=5)
    consumed_at = models.DateTimeField(null=True, blank=True)
    invalidated_at = models.DateTimeField(null=True, blank=True)
    delivery_status = models.CharField(
        max_length=20,
        choices=DeliveryStatus.choices,
        default=DeliveryStatus.PENDING,
    )
    request_ip = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user', '-created_at']),
            models.Index(fields=['email', '-created_at']),
            models.Index(fields=['request_ip', '-created_at']),
            models.Index(fields=['created_at']),
            models.Index(fields=['user', 'email', 'consumed_at', 'invalidated_at']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(max_attempts__gt=0),
                name='challenge_max_attempts_positive',
            ),
            models.CheckConstraint(
                condition=models.Q(attempts__lte=models.F('max_attempts')),
                name='challenge_attempts_lte_max',
            ),
            models.CheckConstraint(
                condition=~(
                    models.Q(consumed_at__isnull=False)
                    & models.Q(invalidated_at__isnull=False)
                ),
                name='challenge_not_both_consumed_and_invalidated',
            ),
        ]

    def __str__(self):
        return f"VerificationChallenge #{self.id} for User #{self.user_id} ({self.delivery_status})"


class VerificationQuotaLock(models.Model):
    """
    Lightweight database lock row used with SELECT ... FOR UPDATE to serialize
    multi-process rolling-window quota reservation without holding locks during SMTP I/O.
    """
    key = models.CharField(max_length=64, unique=True)

    def __str__(self):
        return self.key


class VerificationAttemptLog(models.Model):
    """
    Persistent verification-attempt log used for multi-process per-user and per-IP
    throttling on POST /api/accounts/student/verify-otp/.
    """
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='verification_attempt_logs',
    )
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user', '-created_at']),
            models.Index(fields=['ip_address', '-created_at']),
        ]


class PasswordResetRequestLog(models.Model):
    """
    Persistent rate-limit & shared-SMTP audit log for password recovery endpoints.
    Stores only keyed HMAC-SHA256 digests for email addresses (never plaintext email addresses
    or raw password reset tokens).
    """
    class Action(models.TextChoices):
        REQUEST = 'REQUEST', 'Reset Email Request'
        CONFIRM_EMAIL = 'CONFIRM_EMAIL', 'Password Changed Email'
        VALIDATE = 'VALIDATE', 'Token Validation / Confirm Attempt'

    email_hmac = models.CharField(max_length=64, blank=True, default='')
    request_ip = models.GenericIPAddressField(null=True, blank=True)
    action = models.CharField(max_length=20, choices=Action.choices)
    email_dispatched = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['email_hmac', '-created_at'], name='pwreset_email_created_idx'),
            models.Index(fields=['request_ip', '-created_at'], name='pwreset_ip_created_idx'),
            models.Index(fields=['action', '-created_at'], name='pwreset_action_created_idx'),
            models.Index(fields=['created_at'], name='pwreset_created_idx'),
        ]

    def __str__(self):
        return f"PasswordResetLog #{self.id} ({self.action})"


class LegalDocumentVersion(models.Model):
    """
    Immutable published or draft snapshot for each versioned legal document.
    Ensures every UserAgreement can always be traced to the exact text presented.
    """
    class DocumentType(models.TextChoices):
        TERMS = 'TERMS', 'Terms of Service'
        PRIVACY_POLICY = 'PRIVACY_POLICY', 'Privacy Policy'

    class PublicationStatus(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft (Pending Owner & Legal Review)'
        APPROVED = 'APPROVED', 'Owner Approved'

    document_type = models.CharField(max_length=32, choices=DocumentType.choices)
    version = models.CharField(max_length=32)
    title = models.CharField(max_length=255)
    effective_date = models.CharField(max_length=32)
    publication_status = models.CharField(
        max_length=20,
        choices=PublicationStatus.choices,
        default=PublicationStatus.DRAFT,
    )
    content_hash = models.CharField(max_length=64)
    content_snapshot = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['document_type', '-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['document_type', 'version'],
                name='unique_legal_doc_type_version',
            ),
        ]
        indexes = [
            models.Index(fields=['document_type', 'version'], name='legaldoc_type_ver_idx'),
        ]

    def __str__(self):
        return f"{self.document_type} v{self.version} ({self.publication_status})"


class UserAgreement(models.Model):
    """
    Versioned legal acceptance (Terms of Service) and acknowledgment (Privacy Policy) log.
    Uses server timestamps only and never overwrites historical version acceptances.
    """
    class DocumentType(models.TextChoices):
        TERMS = 'TERMS', 'Terms of Service'
        PRIVACY_POLICY = 'PRIVACY_POLICY', 'Privacy Policy'

    class Action(models.TextChoices):
        ACCEPTED = 'ACCEPTED', 'Accepted'
        ACKNOWLEDGED = 'ACKNOWLEDGED', 'Acknowledged'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='legal_agreements',
    )
    document_type = models.CharField(max_length=32, choices=DocumentType.choices)
    document_version = models.CharField(max_length=32)
    action = models.CharField(max_length=20, choices=Action.choices)
    document_snapshot = models.ForeignKey(
        LegalDocumentVersion,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='user_agreements',
    )
    document_content_hash = models.CharField(max_length=64, blank=True, default='')
    recorded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-recorded_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'document_type', 'document_version', 'action'],
                name='unique_user_doc_version_action',
            ),
            models.CheckConstraint(
                condition=(
                    (
                        models.Q(document_type='TERMS')
                        & models.Q(action='ACCEPTED')
                    )
                    | (
                        models.Q(document_type='PRIVACY_POLICY')
                        & models.Q(action='ACKNOWLEDGED')
                    )
                ),
                name='valid_agreement_document_action_pair',
            ),
        ]
        indexes = [
            models.Index(
                fields=['user', 'document_type', 'document_version'],
                name='ua_user_doc_ver_idx',
            ),
            models.Index(fields=['recorded_at'], name='ua_recorded_at_idx'),
        ]

    def __str__(self):
        return (
            f"UserAgreement #{self.id}: user={self.user_id} "
            f"{self.document_type} v{self.document_version} ({self.action})"
        )
