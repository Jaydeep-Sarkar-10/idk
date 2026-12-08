from datetime import timedelta
from decimal import Decimal, InvalidOperation
import logging

from django.apps import apps
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import Notification

logger = logging.getLogger(__name__)
User = get_user_model()


def format_inr_amount(value):
    """
    Format a Decimal currency amount for safe UI summaries without floats.
    e.g. Decimal('2500.00') -> '2,500', Decimal('199.50') -> '199.50'
    """
    if value is None:
        return '0'
    try:
        dec = value if isinstance(value, Decimal) else Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return '0'

    if dec == dec.to_integral_value():
        return f"{int(dec):,}"
    return f"{dec:,.2f}"


def _build_chat_notification_copy(*, notification_type, group_count, is_request_owner=False, has_listing=False, is_listing_owner=False):
    if notification_type == Notification.NotificationType.CAMPUS_REQUEST_RESPONSE:
        title = 'Campus request response'
        if group_count <= 1:
            if is_request_owner:
                return title, 'A student contacted you about your campus request.'
            return title, 'A student replied regarding a campus request.'
        if is_request_owner:
            return title, f'A student sent {group_count} messages about your campus request.'
        return title, f'{group_count} new messages regarding a campus request.'

    title = 'New message'
    if group_count <= 1:
        if has_listing and is_listing_owner:
            return title, 'A student sent you a message about your listing.'
        if has_listing:
            return title, 'A student sent you a message about a listing.'
        return title, 'A student sent you a new message.'

    if has_listing and is_listing_owner:
        return title, f'A student sent {group_count} messages about your listing.'
    if has_listing:
        return title, f'A student sent {group_count} messages about a listing.'
    return title, f'A student sent you {group_count} new messages.'


def notify_chat_message_persisted(*, conversation_id, sender_id, dedup_suffix=None):
    """
    Create or atomically group an unread notification when a valid chat message persists.
    Concurrency strategy: locks the active recipient User row inside transaction.atomic() so
    simultaneous messages in the same conversation serialize cleanly into one unread row
    enforced by PostgreSQL's partial unique constraint without lost group_count updates.
    Never copies raw message text into summaries and never notifies the sender.
    """
    Conversation = apps.get_model('chat', 'Conversation')

    conv = (
        Conversation.objects.select_related('listing', 'request')
        .filter(pk=conversation_id)
        .first()
    )
    if not conv:
        return None

    if sender_id not in (conv.buyer_id, conv.seller_id):
        return None

    recipient_id = conv.seller_id if sender_id == conv.buyer_id else conv.buyer_id
    if recipient_id == sender_id:
        return None

    if conv.request_id is not None:
        notification_type = Notification.NotificationType.CAMPUS_REQUEST_RESPONSE
        is_request_owner = bool(conv.request and conv.request.user_id == recipient_id)
        has_listing = False
        is_listing_owner = False
    else:
        notification_type = Notification.NotificationType.NEW_MESSAGE
        is_request_owner = False
        has_listing = bool(conv.listing_id)
        is_listing_owner = bool(conv.listing and conv.listing.seller_id == recipient_id)

    event_dedup_key = f"msg:{dedup_suffix}" if dedup_suffix else None

    with transaction.atomic():
        locked_recipient = (
            User.objects.select_for_update()
            .filter(pk=recipient_id, is_active=True)
            .first()
        )
        if not locked_recipient:
            return None

        if event_dedup_key and Notification.objects.filter(
            recipient_id=recipient_id,
            dedup_key=event_dedup_key,
        ).exists():
            return None

        unread_group = (
            Notification.objects.select_for_update()
            .filter(
                recipient_id=recipient_id,
                conversation_id=conv.id,
                is_read=False,
                notification_type__in=[
                    Notification.NotificationType.NEW_MESSAGE,
                    Notification.NotificationType.CAMPUS_REQUEST_RESPONSE,
                ],
            )
            .first()
        )

        if unread_group:
            next_count = unread_group.group_count + 1
            title, message = _build_chat_notification_copy(
                notification_type=notification_type,
                group_count=next_count,
                is_request_owner=is_request_owner,
                has_listing=has_listing,
                is_listing_owner=is_listing_owner,
            )
            unread_group.actor_id = sender_id
            unread_group.notification_type = notification_type
            unread_group.title = title
            unread_group.message = message
            unread_group.group_count = next_count
            unread_group.campus_request_id = conv.request_id
            unread_group.listing_id = conv.listing_id
            unread_group.save(
                update_fields=[
                    'actor',
                    'notification_type',
                    'title',
                    'message',
                    'group_count',
                    'campus_request',
                    'listing',
                    'updated_at',
                ]
            )
            return unread_group

        title, message = _build_chat_notification_copy(
            notification_type=notification_type,
            group_count=1,
            is_request_owner=is_request_owner,
            has_listing=has_listing,
            is_listing_owner=is_listing_owner,
        )
        try:
            return Notification.objects.create(
                recipient_id=recipient_id,
                actor_id=sender_id,
                notification_type=notification_type,
                title=title,
                message=message,
                listing_id=conv.listing_id,
                conversation_id=conv.id,
                campus_request_id=conv.request_id,
                group_key=f'conv:{conv.id}',
                group_count=1,
                dedup_key=event_dedup_key,
            )
        except IntegrityError:
            # Rare race fallback: group onto the concurrently inserted unread row
            unread_group = Notification.objects.select_for_update().filter(
                recipient_id=recipient_id,
                conversation_id=conv.id,
                is_read=False,
                notification_type__in=[
                    Notification.NotificationType.NEW_MESSAGE,
                    Notification.NotificationType.CAMPUS_REQUEST_RESPONSE,
                ],
            ).first()
            if not unread_group:
                return None
            next_count = unread_group.group_count + 1
            title, message = _build_chat_notification_copy(
                notification_type=notification_type,
                group_count=next_count,
                is_request_owner=is_request_owner,
                has_listing=has_listing,
                is_listing_owner=is_listing_owner,
            )
            unread_group.actor_id = sender_id
            unread_group.notification_type = notification_type
            unread_group.title = title
            unread_group.message = message
            unread_group.group_count = next_count
            unread_group.save(
                update_fields=['actor', 'notification_type', 'title', 'message', 'group_count', 'updated_at']
            )
            return unread_group


def dispatch_wishlist_listing_update_notifications(
    *,
    listing_id,
    old_status,
    new_status,
    old_listing_type,
    new_listing_type,
    old_price,
    new_price,
    old_rental_price,
    new_rental_price,
    version_token,
):
    """
    Create bulk in-app notifications for Wishlist users following committed listing updates.
    Uses 1 SELECT query for recipient IDs and 1 bulk_create(ignore_conflicts=True) query
    so fan-out never loops per recipient and retries cannot create duplicates.
    Note: Synchronous fan-out is suitable for campus scale; massive future follower counts
    would benefit from async task queues.
    """
    Listing = apps.get_model('listings', 'Listing')
    Wishlist = apps.get_model('listings', 'Wishlist')

    listing = Listing.objects.select_related('seller').filter(pk=listing_id).first()
    if not listing or not listing.seller or not listing.seller.is_active:
        return 0

    events = []

    # 1. Availability transitions (only exact valid campus lifecycle changes)
    if old_status != new_status:
        if old_status == 'ACTIVE' and new_status in ('SOLD', 'RENTED', 'INACTIVE'):
            if new_listing_type == 'RENT':
                msg = 'A saved rental is currently unavailable.'
            else:
                msg = 'A saved listing is no longer available.'
            events.append({
                'notification_type': Notification.NotificationType.WISHLIST_LISTING_UNAVAILABLE,
                'title': 'Saved listing unavailable',
                'message': msg,
                'dedup_key': f'wl:unavail:{listing.pk}:{old_status}:{new_status}:{version_token}',
                'group_key': f'wl:unavail:{listing.pk}',
            })
        elif old_status in ('SOLD', 'RENTED', 'INACTIVE') and new_status == 'ACTIVE':
            msg = (
                'A saved rental is available again.'
                if new_listing_type == 'RENT'
                else 'A saved product is available again.'
            )
            events.append({
                'notification_type': Notification.NotificationType.WISHLIST_LISTING_AVAILABLE,
                'title': 'Saved item available again',
                'message': msg,
                'dedup_key': f'wl:avail:{listing.pk}:{old_status}:{new_status}:{version_token}',
                'group_key': f'wl:avail:{listing.pk}',
            })

    # 2. Effective price drops while listing remains active and listing_type matches
    if (
        old_listing_type == new_listing_type
        and old_status == 'ACTIVE'
        and new_status == 'ACTIVE'
    ):
        if new_listing_type == 'SELL':
            if old_price is not None and new_price is not None and new_price < old_price:
                events.append({
                    'notification_type': Notification.NotificationType.WISHLIST_PRICE_DROP,
                    'title': 'Price drop on saved item',
                    'message': (
                        f'A saved product dropped from ₹{format_inr_amount(old_price)} '
                        f'to ₹{format_inr_amount(new_price)}.'
                    ),
                    'dedup_key': f'wl:drop:{listing.pk}:SELL:{old_price}:{new_price}:{version_token}',
                    'group_key': f'wl:drop:{listing.pk}',
                })
        elif new_listing_type == 'RENT':
            if (
                old_rental_price is not None
                and new_rental_price is not None
                and new_rental_price < old_rental_price
            ):
                events.append({
                    'notification_type': Notification.NotificationType.WISHLIST_PRICE_DROP,
                    'title': 'Price drop on saved rental',
                    'message': (
                        f'A saved rental dropped from ₹{format_inr_amount(old_rental_price)}/day '
                        f'to ₹{format_inr_amount(new_rental_price)}/day.'
                    ),
                    'dedup_key': f'wl:drop:{listing.pk}:RENT:{old_rental_price}:{new_rental_price}:{version_token}',
                    'group_key': f'wl:drop:{listing.pk}',
                })

    if not events:
        return 0

    recipient_ids = list(
        Wishlist.objects
        .filter(listing_id=listing.pk, user__is_active=True)
        .exclude(user_id=listing.seller_id)
        .values_list('user_id', flat=True)
    )
    if not recipient_ids:
        return 0

    notifications_to_create = [
        Notification(
            recipient_id=recipient_id,
            actor_id=None,
            notification_type=ev['notification_type'],
            title=ev['title'],
            message=ev['message'],
            listing_id=listing.pk,
            group_key=ev['group_key'],
            group_count=1,
            dedup_key=ev['dedup_key'],
        )
        for ev in events
        for recipient_id in recipient_ids
    ]

    Notification.objects.bulk_create(notifications_to_create, ignore_conflicts=True)
    return len(notifications_to_create)


def mark_conversation_notifications_read(*, user_id, conversation_id, cutoff=None):
    """
    Mark unread chat/request notifications for one specific conversation as read up to cutoff.
    Leaves other conversations untouched and preserves concurrent newer notifications.
    """
    now = cutoff or timezone.now()
    return (
        Notification.objects
        .filter(
            recipient_id=user_id,
            conversation_id=conversation_id,
            is_read=False,
            notification_type__in=[
                Notification.NotificationType.NEW_MESSAGE,
                Notification.NotificationType.CAMPUS_REQUEST_RESPONSE,
            ],
            updated_at__lte=now,
        )
        .update(is_read=True, read_at=now)
    )


def get_unread_notification_count(user_id):
    return Notification.objects.filter(recipient_id=user_id, is_read=False).count()


def mark_notification_read(*, user_id, notification_id):
    with transaction.atomic():
        notif = (
            Notification.objects
            .select_for_update()
            .filter(pk=notification_id, recipient_id=user_id)
            .first()
        )
        if not notif:
            return None
        if not notif.is_read:
            notif.is_read = True
            notif.read_at = timezone.now()
            notif.save(update_fields=['is_read', 'read_at'])
        return notif


def mark_all_notifications_read(*, user_id):
    now = timezone.now()
    updated = (
        Notification.objects
        .filter(recipient_id=user_id, is_read=False, updated_at__lte=now)
        .update(is_read=True, read_at=now)
    )
    remaining = get_unread_notification_count(user_id)
    return {'updated_count': updated, 'unread_count': remaining}


def cleanup_expired_notifications(*, retention_days=None, dry_run=False):
    days = retention_days if retention_days is not None else getattr(settings, 'NOTIFICATION_RETENTION_DAYS', 90)
    if days < 1:
        raise ValueError('retention_days must be at least 1.')

    cutoff = timezone.now() - timedelta(days=days)
    qs = Notification.objects.filter(updated_at__lt=cutoff)
    if dry_run:
        return {'days': days, 'dry_run': True, 'count': qs.count()}
    deleted_count, _ = qs.delete()
    return {'days': days, 'dry_run': False, 'count': deleted_count}
