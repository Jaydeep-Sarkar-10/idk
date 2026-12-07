from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction

from .models import Listing, Wishlist

User = get_user_model()


class WishlistError(Exception):
    def __init__(self, message, code='wishlist_error', status_code=400):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


def is_listing_publicly_available(listing):
    """
    A listing is publicly available for saving/viewing when its status is ACTIVE
    and its seller account is active.
    """
    if not listing:
        return False
    seller = getattr(listing, 'seller', None)
    if not seller or not seller.is_active:
        return False
    return listing.status == Listing.Status.ACTIVE


def save_listing_to_wishlist(user, listing_id):
    """
    Idempotently save an active, non-owned listing to the authenticated active user's Wishlist.
    Uses transaction.atomic() and User row locking to prevent concurrent requests from
    exceeding WISHLIST_MAX_ITEMS while remaining deadlock-free and idempotent.
    Returns (wishlist_entry, created).
    """
    if not user or not user.is_authenticated:
        raise WishlistError(
            'Authentication credentials were not provided.',
            code='authentication_required',
            status_code=401,
        )

    if not user.is_active:
        raise WishlistError(
            'Account is inactive.',
            code='account_inactive',
            status_code=403,
        )

    max_items = getattr(settings, 'WISHLIST_MAX_ITEMS', 200)

    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)
        if not locked_user.is_active:
            raise WishlistError(
                'Account is inactive.',
                code='account_inactive',
                status_code=403,
            )

        listing = (
            Listing.objects.select_related('seller')
            .filter(pk=listing_id)
            .first()
        )
        if listing is None:
            raise WishlistError(
                'Listing not found.',
                code='listing_not_found',
                status_code=404,
            )

        if listing.seller_id == locked_user.pk:
            raise WishlistError(
                'You cannot save your own listing to your Wishlist.',
                code='cannot_save_own_listing',
                status_code=400,
            )

        if not is_listing_publicly_available(listing):
            raise WishlistError(
                'Only active listings can be saved to your Wishlist.',
                code='listing_not_available',
                status_code=400,
            )

        existing = (
            Wishlist.objects.select_related('listing', 'listing__seller')
            .filter(user=locked_user, listing_id=listing.pk)
            .first()
        )
        if existing is not None:
            return existing, False

        current_count = Wishlist.objects.filter(user=locked_user).count()
        if current_count >= max_items:
            raise WishlistError(
                f'Wishlist limit reached (maximum {max_items} saved listings). Remove items to save more.',
                code='wishlist_limit_exceeded',
                status_code=400,
            )

        try:
            with transaction.atomic():
                entry = Wishlist.objects.create(user=locked_user, listing=listing)
                return entry, True
        except IntegrityError:
            existing = (
                Wishlist.objects.select_related('listing', 'listing__seller')
                .filter(user=locked_user, listing_id=listing_id)
                .first()
            )
            if existing is not None:
                return existing, False
            if not Listing.objects.filter(pk=listing_id).exists():
                raise WishlistError(
                    'Listing not found.',
                    code='listing_not_found',
                    status_code=404,
                )
            raise


def remove_listing_from_wishlist(user, listing_id):
    """
    Idempotently remove a listing from the authenticated user's Wishlist without
    affecting the underlying Listing or other users' Wishlists.
    """
    if not user or not user.is_authenticated:
        raise WishlistError(
            'Authentication credentials were not provided.',
            code='authentication_required',
            status_code=401,
        )

    if not user.is_active:
        raise WishlistError(
            'Account is inactive.',
            code='account_inactive',
            status_code=403,
        )

    with transaction.atomic():
        Wishlist.objects.filter(user_id=user.pk, listing_id=listing_id).delete()
