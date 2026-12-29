from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal
import io
from unittest.mock import patch

from asgiref.sync import async_to_sync
from django.contrib.admin.sites import AdminSite
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import connections
from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from accounts.agreement_service import record_user_agreements
from accounts.models import University
from campus_requests.models import Request as CampusRequest
from chat.consumers import ChatConsumer
from chat.models import Conversation, Message
from listings.models import Listing, Wishlist
from notifications.admin import NotificationAdmin
from notifications.models import Notification
from notifications.services import (
    dispatch_wishlist_listing_update_notifications,
    notify_chat_message_persisted,
)

User = get_user_model()


def verify_user(user, uni, uni_email):
    user.university = uni
    user.university_email = uni_email
    user.is_student_verified = True
    user.student_verified_at = timezone.now()
    user.save()
    record_user_agreements(user)
    return user


class NotificationAuthAndManagementTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.uni, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.user_a = verify_user(
            User.objects.create_user(
                email='notifa@student.edu',
                username='notif_user_a',
                password='StrongPassword123!',
                mobile_number='9811100011',
            ),
            self.uni,
            'notifa@cuchd.in',
        )
        self.user_b = User.objects.create_user(
            email='notifb@gmail.com',
            username='notif_user_b',
            password='StrongPassword123!',
            mobile_number='9811100022',
        )
        record_user_agreements(self.user_b)
        self.inactive_user = User.objects.create_user(
            email='notifinactive@gmail.com',
            username='notif_inactive',
            password='StrongPassword123!',
            is_active=False,
        )

        self.listing = Listing.objects.create(
            seller=self.user_a,
            title='Lab Coat',
            description='Private description detail',
            category='Miscellaneous',
            listing_type=Listing.ListingType.SELL,
            price=Decimal('500.00'),
        )
        self.conv = Conversation.objects.create(
            buyer=self.user_b,
            seller=self.user_a,
            listing=self.listing,
            listing_title=self.listing.title,
        )
        self.chat_msg = Message.objects.create(
            conversation=self.conv,
            sender=self.user_b,
            content='Secret private message body should not leak into notifications',
            is_read=False,
        )

    def test_auth_inactive_isolation_cache_headers_and_admin(self):
        # Guests denied everywhere
        self.assertEqual(self.client.get('/api/notifications/').status_code, 401)
        self.assertEqual(self.client.get('/api/notifications/unread-count/').status_code, 401)
        self.assertEqual(self.client.post('/api/notifications/mark-all-read/').status_code, 401)

        # Inactive user denied
        self.client.force_authenticate(user=self.inactive_user)
        self.assertEqual(self.client.get('/api/notifications/').status_code, 403)
        self.assertEqual(self.client.get('/api/notifications/unread-count/').status_code, 403)

        # Unverified active user can access own notifications
        n_a = Notification.objects.create(
            recipient=self.user_a,
            actor=self.user_b,
            notification_type=Notification.NotificationType.NEW_MESSAGE,
            title='New message',
            message='A student sent you a message about your listing.',
            conversation=self.conv,
            listing=self.listing,
        )
        n_b = Notification.objects.create(
            recipient=self.user_b,
            notification_type=Notification.NotificationType.WISHLIST_PRICE_DROP,
            title='Price drop on saved item',
            message='A saved product dropped from ₹500 to ₹400.',
            listing=self.listing,
        )

        self.client.force_authenticate(user=self.user_b)
        res_b = self.client.get('/api/notifications/')
        self.assertEqual(res_b.status_code, 200)
        self.assertIn('no-store', res_b['Cache-Control'])
        self.assertEqual([x['id'] for x in res_b.json()['results']], [n_b.id])

        # User B cannot read or delete User A's notification (uniform 404)
        self.assertEqual(self.client.patch(f'/api/notifications/{n_a.id}/read/').status_code, 404)
        self.assertEqual(self.client.delete(f'/api/notifications/{n_a.id}/').status_code, 404)
        self.assertTrue(Notification.objects.filter(pk=n_a.id).exists())

        # Admin restricts manual adds
        admin_obj = NotificationAdmin(Notification, AdminSite())
        self.assertFalse(admin_obj.has_add_permission(None))

    def test_pagination_filters_read_mark_all_delete_chat_distinctness_and_queries(self):
        # Create 24 notifications for user_a across categories
        for idx in range(22):
            Notification.objects.create(
                recipient=self.user_a,
                notification_type=Notification.NotificationType.WISHLIST_PRICE_DROP,
                title=f'Drop {idx}',
                message=f'Message {idx}',
                listing=self.listing,
                is_read=(idx < 10),
            )
        msg_notif = Notification.objects.create(
            recipient=self.user_a,
            actor=self.user_b,
            notification_type=Notification.NotificationType.NEW_MESSAGE,
            title='New message',
            message='A student sent you a message about your listing.',
            conversation=self.conv,
            listing=self.listing,
            is_read=False,
        )

        self.client.force_authenticate(user=self.user_a)

        # Unread count uses 3 bounded queries (1 legal check + 1 notif count + 1 unread chat message count)
        with self.assertNumQueries(3):
            count_res = self.client.get('/api/notifications/unread-count/')
        self.assertEqual(count_res.status_code, 200)
        self.assertEqual(count_res.json(), {'unread_count': 13, 'unread_message_count': 1})

        # List uses 3 bounded queries (1 legal agreement check + COUNT + SELECT) and defaults to page_size=20, capped at 50
        with self.assertNumQueries(3):
            page1 = self.client.get('/api/notifications/')
        self.assertEqual(page1.status_code, 200)
        self.assertEqual(page1.json()['count'], 23)
        self.assertEqual(len(page1.json()['results']), 20)
        self.assertEqual(page1.json()['results'][0]['id'], msg_notif.id)

        # Page size > 50 clamped; invalid page_size -> 400
        self.assertEqual(self.client.get('/api/notifications/?page_size=0').status_code, 400)
        self.assertEqual(self.client.get('/api/notifications/?page_size=abc').status_code, 400)
        capped = self.client.get('/api/notifications/?page_size=999')
        self.assertEqual(capped.status_code, 200)
        self.assertEqual(len(capped.json()['results']), 23)

        # Filters: unread=true, category=messages, category=marketplace
        self.assertEqual(self.client.get('/api/notifications/?unread=true').json()['count'], 13)
        self.assertEqual(self.client.get('/api/notifications/?category=messages').json()['count'], 1)
        self.assertEqual(self.client.get('/api/notifications/?category=marketplace').json()['count'], 22)
        self.assertEqual(self.client.get('/api/notifications/?category=unknown').status_code, 400)

        # Individual mark-as-read is idempotent and leaves chat Message.is_read untouched!
        r1 = self.client.patch(f'/api/notifications/{msg_notif.id}/read/')
        self.assertEqual(r1.status_code, 200)
        first_read_at = r1.json()['read_at']
        self.assertTrue(r1.json()['is_read'])
        r2 = self.client.patch(f'/api/notifications/{msg_notif.id}/read/')
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json()['read_at'], first_read_at)
        self.chat_msg.refresh_from_db()
        self.assertFalse(self.chat_msg.is_read)

        # Mark-all-read updates only user_a remaining 12 unread and preserves chat Message.is_read
        n_b = Notification.objects.create(
            recipient=self.user_b,
            notification_type=Notification.NotificationType.WISHLIST_LISTING_AVAILABLE,
            title='Available',
            message='Available again',
            is_read=False,
        )
        mark_all = self.client.post('/api/notifications/mark-all-read/')
        self.assertEqual(mark_all.status_code, 200)
        self.assertEqual(mark_all.json(), {'updated_count': 12, 'unread_count': 0})
        n_b.refresh_from_db()
        self.assertFalse(n_b.is_read)
        self.chat_msg.refresh_from_db()
        self.assertFalse(self.chat_msg.is_read)

        # Delete notification preserves listing, conversation, and chat message
        del_res = self.client.delete(f'/api/notifications/{msg_notif.id}/')
        self.assertEqual(del_res.status_code, 204)
        self.assertTrue(Listing.objects.filter(pk=self.listing.id).exists())
        self.assertTrue(Conversation.objects.filter(pk=self.conv.id).exists())
        self.assertTrue(Message.objects.filter(pk=self.chat_msg.id).exists())

    def test_cleanup_notifications_management_command_and_dry_run(self):
        old_n = Notification.objects.create(
            recipient=self.user_a,
            notification_type=Notification.NotificationType.NEW_MESSAGE,
            title='Old',
            message='Old notif',
            conversation=self.conv,
        )
        recent_n = Notification.objects.create(
            recipient=self.user_a,
            notification_type=Notification.NotificationType.WISHLIST_PRICE_DROP,
            title='Recent',
            message='Recent notif',
            listing=self.listing,
        )
        Notification.objects.filter(pk=old_n.pk).update(updated_at=timezone.now() - timedelta(days=120))
        Notification.objects.filter(pk=recent_n.pk).update(updated_at=timezone.now() - timedelta(days=5))

        out_dry = io.StringIO()
        call_command('cleanup_notifications', '--days', '90', '--dry-run', stdout=out_dry)
        self.assertIn('1 notification', out_dry.getvalue())
        self.assertTrue(Notification.objects.filter(pk=old_n.pk).exists())

        out_real = io.StringIO()
        call_command('cleanup_notifications', '--days', '90', stdout=out_real)
        self.assertIn('Deleted 1 notification', out_real.getvalue())
        self.assertFalse(Notification.objects.filter(pk=old_n.pk).exists())
        self.assertTrue(Notification.objects.filter(pk=recent_n.pk).exists())
        self.assertTrue(Conversation.objects.filter(pk=self.conv.pk).exists())
        self.assertTrue(Listing.objects.filter(pk=self.listing.pk).exists())


class NotificationWishlistIntegrationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.uni, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller = verify_user(
            User.objects.create_user(
                email='ncseller@student.edu',
                username='nc_seller',
                password='StrongPassword123!',
                mobile_number='9822200001',
            ),
            self.uni,
            'ncseller@cuchd.in',
        )
        self.buyer = verify_user(
            User.objects.create_user(
                email='ncbuyer@student.edu',
                username='nc_buyer',
                password='StrongPassword123!',
                mobile_number='9822200002',
            ),
            self.uni,
            'ncbuyer@cuchd.in',
        )
        self.requester = verify_user(
            User.objects.create_user(
                email='ncreq@student.edu',
                username='nc_requester',
                password='StrongPassword123!',
                mobile_number='9822200003',
            ),
            self.uni,
            'ncreq@cuchd.in',
        )

    def test_wishlist_price_drops_availability_transitions_privacy_and_fanout(self):
        sell_listing = Listing.objects.create(
            seller=self.seller,
            title='Graphing Calculator',
            description='Secret seller notes 9822200001',
            category='Electronics & Gadgets',
            listing_type=Listing.ListingType.SELL,
            price=Decimal('2500.00'),
        )
        rent_listing = Listing.objects.create(
            seller=self.seller,
            title='Mountain Cycle',
            description='Good tires',
            category='Cycles & Mobility',
            listing_type=Listing.ListingType.RENT,
            rental_price=Decimal('150.00'),
            security_deposit=Decimal('1000.00'),
        )
        Wishlist.objects.create(user=self.buyer, listing=sell_listing)
        Wishlist.objects.create(user=self.requester, listing=sell_listing)
        Wishlist.objects.create(user=self.buyer, listing=rent_listing)

        self.client.force_authenticate(user=self.seller)

        # Price increase -> NO notification
        with self.captureOnCommitCallbacks(execute=True):
            self.client.patch(f'/api/listings/{sell_listing.id}/', {'price': '2700.00'}, format='json')
        self.assertEqual(Notification.objects.count(), 0)

        # Unchanged price -> NO notification
        with self.captureOnCommitCallbacks(execute=True):
            self.client.patch(f'/api/listings/{sell_listing.id}/', {'price': '2700.00'}, format='json')
        self.assertEqual(Notification.objects.count(), 0)

        # Security deposit change only on RENT -> NO price-drop notification
        with self.captureOnCommitCallbacks(execute=True):
            self.client.patch(f'/api/listings/{rent_listing.id}/', {'security_deposit': '500.00'}, format='json')
        self.assertEqual(Notification.objects.count(), 0)

        # Invalid/failed update -> NO notification
        with self.captureOnCommitCallbacks(execute=True):
            bad_res = self.client.patch(f'/api/listings/{sell_listing.id}/', {'price': '-10.00'}, format='json')
            self.assertEqual(bad_res.status_code, 400)
        self.assertEqual(Notification.objects.count(), 0)

        # Valid SELL price drop (2700 -> 2000) notifies both Wishlist users in bulk (seller never notified)
        with self.captureOnCommitCallbacks(execute=True):
            res_drop = self.client.patch(f'/api/listings/{sell_listing.id}/', {'price': '2000.00'}, format='json')
            self.assertEqual(res_drop.status_code, 200)
        self.assertEqual(Notification.objects.filter(recipient=self.seller).count(), 0)
        drop_notifs = Notification.objects.filter(
            notification_type=Notification.NotificationType.WISHLIST_PRICE_DROP,
            listing=sell_listing,
        )
        self.assertEqual(drop_notifs.count(), 2)
        self.assertIn('₹2,700 to ₹2,000', drop_notifs.first().message)

        # Valid RENT daily rate drop (150 -> 100) notifies buyer
        with self.captureOnCommitCallbacks(execute=True):
            self.client.patch(f'/api/listings/{rent_listing.id}/', {'rental_price': '100.00'}, format='json')
        rent_drop = Notification.objects.get(
            recipient=self.buyer,
            listing=rent_listing,
            notification_type=Notification.NotificationType.WISHLIST_PRICE_DROP,
        )
        self.assertIn('₹150/day to ₹100/day', rent_drop.message)

        # ACTIVE -> SOLD & RENTED & INACTIVE emit unavailable alerts without leaking private descriptions
        with self.captureOnCommitCallbacks(execute=True):
            self.client.patch(f'/api/listings/{sell_listing.id}/', {'status': 'SOLD'}, format='json')
            self.client.patch(f'/api/listings/{rent_listing.id}/', {'status': 'RENTED'}, format='json')
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.buyer,
                listing=sell_listing,
                notification_type=Notification.NotificationType.WISHLIST_LISTING_UNAVAILABLE,
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.buyer,
                listing=rent_listing,
                notification_type=Notification.NotificationType.WISHLIST_LISTING_UNAVAILABLE,
            ).exists()
        )

        # Rechecking API after listing marked INACTIVE masks direct /product/ link -> /wishlist + related_available=False
        with self.captureOnCommitCallbacks(execute=True):
            self.client.patch(f'/api/listings/{sell_listing.id}/', {'status': 'INACTIVE'}, format='json')
        self.client.force_authenticate(user=self.buyer)
        buyer_feed = self.client.get('/api/notifications/?category=marketplace').json()['results']
        inactive_drop_item = next(
            x for x in buyer_feed if x['id'] == drop_notifs.get(recipient=self.buyer).id
        )
        self.assertEqual(inactive_drop_item['target_url'], '/wishlist')
        self.assertFalse(inactive_drop_item['related_available'])

        # Reactivating INACTIVE -> ACTIVE sends available-again notification and restores target_url
        self.client.force_authenticate(user=self.seller)
        with self.captureOnCommitCallbacks(execute=True):
            self.client.patch(f'/api/listings/{sell_listing.id}/', {'status': 'ACTIVE'}, format='json')
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.buyer,
                listing=sell_listing,
                notification_type=Notification.NotificationType.WISHLIST_LISTING_AVAILABLE,
            ).exists()
        )

        # Deleting listing retains notification history safely without breaking serializer
        sell_listing.delete()
        self.client.force_authenticate(user=self.buyer)
        after_delete = self.client.get('/api/notifications/')
        self.assertEqual(after_delete.status_code, 200)
        deleted_entries = [x for x in after_delete.json()['results'] if x['listing_id'] is None]
        self.assertGreaterEqual(len(deleted_entries), 1)
        self.assertEqual(deleted_entries[0]['target_url'], '/wishlist')
        self.assertFalse(deleted_entries[0]['related_available'])


class NotificationChatConsumerTests(TransactionTestCase):
    def setUp(self):
        self.client = APIClient()
        self.uni, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller = verify_user(
            User.objects.create_user(
                email='nccseller@student.edu',
                username='ncc_seller',
                password='StrongPassword123!',
                mobile_number='9822210001',
            ),
            self.uni,
            'nccseller@cuchd.in',
        )
        self.buyer = verify_user(
            User.objects.create_user(
                email='nccbuyer@student.edu',
                username='ncc_buyer',
                password='StrongPassword123!',
                mobile_number='9822210002',
            ),
            self.uni,
            'nccbuyer@cuchd.in',
        )
        self.requester = verify_user(
            User.objects.create_user(
                email='nccreq@student.edu',
                username='ncc_requester',
                password='StrongPassword123!',
                mobile_number='9822210003',
            ),
            self.uni,
            'nccreq@cuchd.in',
        )

    def test_chat_campus_request_grouping_read_sync_and_failure_isolation(self):
        listing = Listing.objects.create(
            seller=self.seller,
            title='Casio Calculator',
            description='Scientific calculator',
            category='Electronics & Gadgets',
            listing_type=Listing.ListingType.SELL,
            price=Decimal('900.00'),
        )
        conv = Conversation.objects.create(
            buyer=self.buyer,
            seller=self.seller,
            listing=listing,
            listing_title=listing.title,
        )

        # Persist two messages via ChatConsumer._save_message -> groups into 1 unread notification for seller only
        consumer = ChatConsumer()
        flag1, msg1 = async_to_sync(consumer._save_message)(conv.id, self.buyer.id, 'First confidential body')
        flag2, msg2 = async_to_sync(consumer._save_message)(conv.id, self.buyer.id, 'Second confidential body')
        self.assertEqual(flag1, 'ok')
        self.assertEqual(flag2, 'ok')
        self.assertEqual(Notification.objects.filter(recipient=self.buyer).count(), 0)

        seller_notifs = list(Notification.objects.filter(recipient=self.seller))
        self.assertEqual(len(seller_notifs), 1)
        n = seller_notifs[0]
        self.assertEqual(n.notification_type, Notification.NotificationType.NEW_MESSAGE)
        self.assertEqual(n.group_count, 2)
        self.assertNotIn('confidential body', n.message)

        # Unauthorized sender cannot trigger notification
        flag_denied, _ = async_to_sync(consumer._save_message)(conv.id, self.requester.id, 'Intruder')
        self.assertEqual(flag_denied, 'denied')
        self.assertEqual(Notification.objects.filter(recipient=self.seller).count(), 1)

        # Campus Request conversation creates single CAMPUS_REQUEST_RESPONSE notification (no NEW_MESSAGE duplicate)
        req = CampusRequest.objects.create(
            user=self.requester,
            title='Need Graphics Tablet',
            category='Electronics & Gadgets',
            description='For design semester',
        )
        req_conv = Conversation.objects.create(
            buyer=self.requester,
            seller=self.seller,
            request=req,
        )
        flag_req, _ = async_to_sync(consumer._save_message)(req_conv.id, self.seller.id, 'I have a tablet')
        self.assertEqual(flag_req, 'ok')
        req_notifs = list(Notification.objects.filter(recipient=self.requester))
        self.assertEqual(len(req_notifs), 1)
        self.assertEqual(req_notifs[0].notification_type, Notification.NotificationType.CAMPUS_REQUEST_RESPONSE)

        # Opening conv syncs ONLY seller's notification on conv without clearing unrelated notifications
        other_notif = Notification.objects.create(
            recipient=self.seller,
            notification_type=Notification.NotificationType.WISHLIST_PRICE_DROP,
            title='Other',
            message='Other unread',
            listing=listing,
        )
        self.client.force_authenticate(user=self.seller)
        msgs_res = self.client.get(f'/api/chat/conversations/{conv.id}/messages/')
        self.assertEqual(msgs_res.status_code, 200)
        n.refresh_from_db()
        other_notif.refresh_from_db()
        self.assertTrue(n.is_read)
        self.assertFalse(other_notif.is_read)

        # Subsequent message creates a fresh unread notification now that old one was read
        async_to_sync(consumer._save_message)(conv.id, self.buyer.id, 'Follow-up after read')
        self.assertEqual(Notification.objects.filter(recipient=self.seller, conversation=conv, is_read=False).count(), 1)
        self.assertEqual(Notification.objects.filter(recipient=self.seller, conversation=conv).count(), 2)

        # Notification failure must not corrupt chat message persistence
        with patch('chat.consumers.notify_chat_message_persisted', side_effect=RuntimeError('Simulated DB error')):
            flag_resilient, msg_resilient = async_to_sync(consumer._save_message)(
                conv.id,
                self.buyer.id,
                'Persisted despite notif failure',
            )
        self.assertEqual(flag_resilient, 'ok')
        self.assertTrue(Message.objects.filter(pk=msg_resilient['id']).exists())


class NotificationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.uni, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller = verify_user(
            User.objects.create_user(
                email='ncconcseller@student.edu',
                username='nc_conc_seller',
                password='StrongPassword123!',
                mobile_number='9833300001',
            ),
            self.uni,
            'ncconcseller@cuchd.in',
        )
        self.buyer = verify_user(
            User.objects.create_user(
                email='ncconcbuyer@student.edu',
                username='nc_conc_buyer',
                password='StrongPassword123!',
                mobile_number='9833300002',
            ),
            self.uni,
            'ncconcbuyer@cuchd.in',
        )
        self.listing = Listing.objects.create(
            seller=self.seller,
            title='Conc Item',
            description='Desc',
            category='Miscellaneous',
            listing_type=Listing.ListingType.SELL,
            price=Decimal('1000.00'),
        )
        self.conv = Conversation.objects.create(
            buyer=self.buyer,
            seller=self.seller,
            listing=self.listing,
            listing_title=self.listing.title,
        )
        Wishlist.objects.create(user=self.buyer, listing=self.listing)

    def test_concurrent_chat_grouping_and_idempotent_wishlist_fanout(self):
        def trigger_chat(_i):
            connections.close_all()
            notify_chat_message_persisted(conversation_id=self.conv.id, sender_id=self.buyer.id)
            connections.close_all()

        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(trigger_chat, range(6)))

        rows = Notification.objects.filter(
            recipient=self.seller,
            conversation=self.conv,
            is_read=False,
        )
        self.assertEqual(rows.count(), 1)
        self.assertEqual(rows.first().group_count, 6)

        # Concurrent duplicate wishlist dispatch with identical version_token yields exactly 1 notification
        def trigger_wishlist(_i):
            connections.close_all()
            dispatch_wishlist_listing_update_notifications(
                listing_id=self.listing.id,
                old_status='ACTIVE',
                new_status='ACTIVE',
                old_listing_type='SELL',
                new_listing_type='SELL',
                old_price=Decimal('1000.00'),
                new_price=Decimal('800.00'),
                old_rental_price=None,
                new_rental_price=None,
                version_token='same-event-v1',
            )
            connections.close_all()

        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(trigger_wishlist, range(4)))

        self.assertEqual(
            Notification.objects.filter(
                recipient=self.buyer,
                notification_type=Notification.NotificationType.WISHLIST_PRICE_DROP,
            ).count(),
            1,
        )
