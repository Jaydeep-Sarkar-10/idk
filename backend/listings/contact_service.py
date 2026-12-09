import re
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from accounts.models import VerificationQuotaLock
from .models import ContactAttemptLog, ContactRevealLog, Listing

User = get_user_model()


class ContactAccessError(Exception):
    def __init__(self, message, code='contact_not_available', status_code=403, retry_after=None):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.retry_after = retry_after


class ContactRateLimitError(ContactAccessError):
    def __init__(
        self,
        message='You have reached the contact request limit. Please try again later.',
        code='contact_rate_limit_exceeded',
        retry_after=60,
    ):
        super().__init__(message, code=code, status_code=429, retry_after=retry_after)


def normalize_indian_mobile(raw_number):
    """
    Normalize a phone number using the same 10-digit representation
    enforced by the User model / accounts serializers.
    Returns the 10-digit string or None if invalid.
    """
    if not raw_number or not isinstance(raw_number, str):
        return None
    cleaned = re.sub(r'\D', '', raw_number)
    if len(cleaned) == 12 and cleaned.startswith('91'):
        cleaned = cleaned[2:]
    if len(cleaned) != 10:
        return None
    return cleaned


def is_valid_mobile_number(raw_number):
    return normalize_indian_mobile(raw_number) is not None


def is_listing_phone_contact_available(listing, viewer=None):
    """
    Evaluate whether phone contact should be advertised as available for a listing
    using already-prefetched seller and seller.university relations.
    Never exposes the mobile number itself.
    """
    if listing.status != Listing.Status.ACTIVE or not listing.show_phone_number:
        return False

    seller = getattr(listing, 'seller', None)
    if not seller or not seller.is_active or not seller.is_student_verified:
        return False

    seller_uni = getattr(seller, 'university', None)
    if not seller_uni or not seller_uni.is_active:
        return False

    if not is_valid_mobile_number(seller.mobile_number):
        return False

    if viewer is not None and getattr(viewer, 'is_authenticated', False):
        if not viewer.is_active:
            return False
        if getattr(viewer, 'is_student_verified', False):
            if viewer.university_id != seller.university_id:
                return False

    return True


def cleanup_old_contact_logs(retention_days=None):
    """
    Delete ContactRevealLog and ContactAttemptLog entries older than retention_days
    (defaults to settings.CONTACT_REVEAL_RETENTION_DAYS = 90) to limit PII retention.
    """
    days = (
        retention_days
        if retention_days is not None
        else getattr(settings, 'CONTACT_REVEAL_RETENTION_DAYS', 90)
    )
    cutoff = timezone.now() - timedelta(days=days)
    reveals_deleted, _ = ContactRevealLog.objects.filter(created_at__lt=cutoff).delete()
    attempts_deleted, _ = ContactAttemptLog.objects.filter(created_at__lt=cutoff).delete()
    return {'reveals_deleted': reveals_deleted, 'attempts_deleted': attempts_deleted}


def reveal_listing_phone(user, listing_id, client_ip=None):
    """
    Perform all 14 mandatory security, same-university, consent, concurrency,
    multi-process PostgreSQL rate-limiting, and audit logging checks before returning
    the seller's normalized mobile number.
    """
    if not user or not user.is_authenticated:
        raise ContactAccessError(
            'Authentication credentials were not provided.',
            code='authentication_required',
            status_code=401,
        )

    max_per_minute = getattr(settings, 'CONTACT_REVEAL_MAX_PER_MINUTE', 5)
    max_per_day = getattr(settings, 'CONTACT_REVEAL_MAX_PER_DAY', 20)
    max_distinct_sellers = getattr(settings, 'CONTACT_REVEAL_MAX_DISTINCT_SELLERS_DAY', 10)
    max_per_ip_day = getattr(settings, 'CONTACT_REVEAL_MAX_PER_IP_DAY', 60)

    now = timezone.now()
    minute_ago = now - timedelta(seconds=60)
    day_ago = now - timedelta(hours=24)

    # Phase 1: Lock buyer row, verify buyer eligibility, enforce attempt quotas,
    # and persist ContactAttemptLog so unsuccessful/repeated attempts count toward abuse limits.
    with transaction.atomic():
        locked_buyer = User.objects.select_for_update().get(pk=user.pk)

        if not locked_buyer.is_active:
            raise ContactAccessError(
                'Account is inactive.',
                code='account_inactive',
                status_code=403,
            )

        if not locked_buyer.is_student_verified:
            raise ContactAccessError(
                'Please verify your university email to continue.',
                code='student_verification_required',
                status_code=403,
            )

        if not locked_buyer.university_id or not locked_buyer.university.is_active:
            raise ContactAccessError(
                'Phone contact is not available for this listing.',
                code='contact_not_available',
                status_code=403,
            )

        user_minute_attempts = ContactAttemptLog.objects.filter(
            viewer=locked_buyer,
            created_at__gte=minute_ago,
        ).order_by('created_at')
        if user_minute_attempts.count() >= max_per_minute:
            oldest = user_minute_attempts.first()
            retry_after = max(1, int(60 - (now - oldest.created_at).total_seconds()) + 1)
            raise ContactRateLimitError(retry_after=retry_after)

        if ContactAttemptLog.objects.filter(
            viewer=locked_buyer,
            created_at__gte=day_ago,
        ).count() >= max_per_day:
            raise ContactRateLimitError(retry_after=3600)

        if client_ip:
            VerificationQuotaLock.objects.get_or_create(key=f'contact_ip:{client_ip}')
            VerificationQuotaLock.objects.select_for_update().get(key=f'contact_ip:{client_ip}')
            if ContactAttemptLog.objects.filter(
                request_ip=client_ip,
                created_at__gte=day_ago,
            ).count() >= max_per_ip_day:
                raise ContactRateLimitError(retry_after=3600)

        attempt = ContactAttemptLog.objects.create(
            viewer=locked_buyer,
            request_ip=client_ip,
            was_disclosed=False,
        )

    # Phase 2: Acquire row locks strictly in canonical User (sorted by pk) -> Listing order
    # so concurrent mobile-number updates (User -> Listing) never deadlock with phone reveals.
    with transaction.atomic():
        seller_id = (
            Listing.objects.filter(pk=listing_id)
            .values_list('seller_id', flat=True)
            .first()
        )
        if seller_id is None:
            raise ContactAccessError(
                'Listing not found.',
                code='listing_not_found',
                status_code=404,
            )

        lock_user_ids = sorted({user.pk, seller_id})
        locked_users = {
            u.pk: u
            for u in User.objects
            .filter(pk__in=lock_user_ids)
            .order_by('pk')
            .select_for_update()
        }
        try:
            locked_listing = Listing.objects.select_for_update().get(pk=listing_id)
        except Listing.DoesNotExist:
            raise ContactAccessError(
                'Listing not found.',
                code='listing_not_found',
                status_code=404,
            )

        buyer = locked_users.get(user.pk)
        seller = locked_users.get(locked_listing.seller_id)

        if not buyer or not buyer.is_active:
            raise ContactAccessError(
                'Account is inactive.',
                code='account_inactive',
                status_code=403,
            )

        if not buyer.is_student_verified:
            raise ContactAccessError(
                'Please verify your university email to continue.',
                code='student_verification_required',
                status_code=403,
            )

        if not buyer.university_id or not buyer.university.is_active:
            raise ContactAccessError(
                'Phone contact is not available for this listing.',
                code='contact_not_available',
                status_code=403,
            )

        if buyer.pk == locked_listing.seller_id:
            raise ContactAccessError(
                'Phone contact is not available for this listing.',
                code='contact_not_available',
                status_code=403,
            )

        if (
            locked_listing.status != Listing.Status.ACTIVE
            or not locked_listing.show_phone_number
            or not seller
            or not seller.is_active
            or not seller.is_student_verified
            or not seller.university_id
            or not seller.university.is_active
            or buyer.university_id != seller.university_id
        ):
            raise ContactAccessError(
                'Phone contact is not available for this listing.',
                code='contact_not_available',
                status_code=403,
            )

        normalized_mobile = normalize_indian_mobile(seller.mobile_number)
        if not normalized_mobile:
            raise ContactAccessError(
                'Phone contact is not available for this listing.',
                code='contact_not_available',
                status_code=403,
            )

        already_revealed_seller_today = ContactRevealLog.objects.filter(
            viewer=buyer,
            seller=seller,
            created_at__gte=day_ago,
        ).exists()
        if not already_revealed_seller_today:
            distinct_sellers_today = (
                ContactRevealLog.objects.filter(
                    viewer=buyer,
                    created_at__gte=day_ago,
                )
                .values('seller_id')
                .distinct()
                .count()
            )
            if distinct_sellers_today >= max_distinct_sellers:
                raise ContactRateLimitError(retry_after=3600)

        ContactRevealLog.objects.create(
            viewer=buyer,
            seller=seller,
            listing=locked_listing,
        )
        ContactAttemptLog.objects.filter(pk=attempt.pk).update(was_disclosed=True)

        return normalized_mobile
