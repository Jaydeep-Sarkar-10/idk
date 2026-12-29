from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import io
import json
import shutil
import tempfile
import time
from unittest.mock import patch
from django.test import TestCase, TransactionTestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.contrib.admin.sites import AdminSite
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, connection, connections, transaction
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework import status

from accounts.agreement_service import record_user_agreements
from accounts.models import StudentVerificationChallenge, University
from accounts.verification_service import revoke_student_verification
from campus_requests.models import Request as CampusRequest
from chat.models import Conversation, Message
from listings.admin import ContactAttemptLogAdmin, ContactRevealLogAdmin, WishlistAdmin
from listings.contact_service import cleanup_old_contact_logs
from listings.models import (
    ContactAttemptLog,
    ContactRevealLog,
    ImageUploadAttemptLog,
    Listing,
    Wishlist,
)

User = get_user_model()


def verify_test_user(user, uni, uni_email):
    user.university = uni
    user.university_email = uni_email
    user.is_student_verified = True
    user.student_verified_at = timezone.now()
    user.save()
    record_user_agreements(user)
    return user


class ListingAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.university, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller = verify_test_user(
            User.objects.create_user(
                email='seller@student.edu',
                username='seller_student',
                password='StrongPassword123!',
                mobile_number='9876500001'
            ),
            self.university,
            'seller.test@cuchd.in',
        )
        self.other_user = verify_test_user(
            User.objects.create_user(
                email='buyer@student.edu',
                username='buyer_student',
                password='StrongPassword123!',
                mobile_number='9876500002'
            ),
            self.university,
            'buyer.test@cuchd.in',
        )

    def test_unauthenticated_cannot_create_listing(self):
        res = self.client.post('/api/listings/', {
            'title': 'Casio Calculator',
            'description': 'Like new calculator',
            'category': 'Electronics & Gadgets',
            'listing_type': 'SELL',
            'price': '500.00'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_create_sell_listing_and_prevent_seller_spoofing(self):
        self.client.force_authenticate(user=self.seller)
        res = self.client.post('/api/listings/', {
            'seller': self.other_user.id,
            'seller_id': self.other_user.id,
            'title': 'Engineering Mathematics Book',
            'description': 'Kreyszig 10th edition, clean pages.',
            'category': 'Books & Study Materials',
            'listing_type': 'SELL',
            'price': '350.00',
            'rental_price': '50.00'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        data = res.json()
        self.assertEqual(data['seller_id'], self.seller.id)
        self.assertEqual(data['seller_username'], self.seller.username)
        self.assertEqual(data['listing_type'], 'SELL')
        self.assertEqual(Decimal(data['price']), Decimal('350.00'))
        self.assertIsNone(data['rental_price'])
        self.assertIsNone(data['security_deposit'])
        self.assertEqual(data['status'], 'ACTIVE')

    def test_create_rent_listing(self):
        self.client.force_authenticate(user=self.seller)
        res = self.client.post('/api/listings/', {
            'title': 'Symphony Air Cooler',
            'description': 'Great for summer hostel room.',
            'category': 'Hostel Essentials',
            'listing_type': 'RENT',
            'rental_price': '60.00',
            'security_deposit': '600.00'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        data = res.json()
        self.assertEqual(data['listing_type'], 'RENT')
        self.assertIsNone(data['price'])
        self.assertEqual(Decimal(data['rental_price']), Decimal('60.00'))
        self.assertEqual(Decimal(data['security_deposit']), Decimal('600.00'))

    def test_invalid_and_negative_prices_rejected(self):
        self.client.force_authenticate(user=self.seller)

        # SELL without price
        res1 = self.client.post('/api/listings/', {
            'title': 'Item 1',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'SELL'
        }, format='json')
        self.assertEqual(res1.status_code, status.HTTP_400_BAD_REQUEST)

        # SELL with negative price
        res2 = self.client.post('/api/listings/', {
            'title': 'Item 2',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '-100.00'
        }, format='json')
        self.assertEqual(res2.status_code, status.HTTP_400_BAD_REQUEST)

        # SELL with zero price
        res3 = self.client.post('/api/listings/', {
            'title': 'Item 3',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '0.00'
        }, format='json')
        self.assertEqual(res3.status_code, status.HTTP_400_BAD_REQUEST)

        # RENT without security deposit
        res4 = self.client.post('/api/listings/', {
            'title': 'Item 4',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'RENT',
            'rental_price': '50.00'
        }, format='json')
        self.assertEqual(res4.status_code, status.HTTP_400_BAD_REQUEST)

        # RENT with negative rental price or negative deposit
        res5 = self.client.post('/api/listings/', {
            'title': 'Item 5',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'RENT',
            'rental_price': '-25.00',
            'security_deposit': '200.00'
        }, format='json')
        self.assertEqual(res5.status_code, status.HTTP_400_BAD_REQUEST)

        res6 = self.client.post('/api/listings/', {
            'title': 'Item 6',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'RENT',
            'rental_price': '25.00',
            'security_deposit': '-50.00'
        }, format='json')
        self.assertEqual(res6.status_code, status.HTTP_400_BAD_REQUEST)

    def test_listing_ownership_permissions_for_update_and_delete(self):
        listing = Listing.objects.create(
            seller=self.seller,
            title='Hercules Cycle',
            description='21 speed gear cycle',
            category='Cycles & Mobility',
            listing_type='SELL',
            price=Decimal('3200.00')
        )

        # Unauthenticated PATCH/DELETE -> 401
        res_unauth = self.client.patch(f'/api/listings/{listing.id}/', {'price': '3000.00'}, format='json')
        self.assertEqual(res_unauth.status_code, status.HTTP_401_UNAUTHORIZED)

        # Non-owner PATCH/DELETE -> 403
        self.client.force_authenticate(user=self.other_user)
        res_patch_other = self.client.patch(f'/api/listings/{listing.id}/', {'price': '3000.00'}, format='json')
        self.assertEqual(res_patch_other.status_code, status.HTTP_403_FORBIDDEN)

        res_del_other = self.client.delete(f'/api/listings/{listing.id}/')
        self.assertEqual(res_del_other.status_code, status.HTTP_403_FORBIDDEN)

        # Owner PATCH -> 200
        self.client.force_authenticate(user=self.seller)
        res_patch_owner = self.client.patch(f'/api/listings/{listing.id}/', {'price': '2950.00', 'status': 'SOLD'}, format='json')
        self.assertEqual(res_patch_owner.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(res_patch_owner.json()['price']), Decimal('2950.00'))
        self.assertEqual(res_patch_owner.json()['status'], 'SOLD')

        # Owner DELETE -> 204
        res_del_owner = self.client.delete(f'/api/listings/{listing.id}/')
        self.assertEqual(res_del_owner.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Listing.objects.filter(id=listing.id).exists())

    def test_fetch_active_listings_filtering_search_and_sorting(self):
        l1 = Listing.objects.create(
            seller=self.seller,
            title='Casio Calculator',
            description='Scientific calculator fx-991EX',
            category='Electronics & Gadgets',
            listing_type='SELL',
            price=Decimal('850.00'),
            status='ACTIVE'
        )
        l2 = Listing.objects.create(
            seller=self.seller,
            title='Engineering Mathematics',
            description='Kreyszig textbook with notes',
            category='Books & Study Materials',
            listing_type='SELL',
            price=Decimal('350.00'),
            status='ACTIVE'
        )
        l3 = Listing.objects.create(
            seller=self.other_user,
            title='Badminton Racket',
            description='Yonex racket for daily rental',
            category='Sports & Fitness',
            listing_type='RENT',
            rental_price=Decimal('40.00'),
            security_deposit=Decimal('300.00'),
            status='ACTIVE'
        )
        # Sold listing should NOT appear in active listings
        Listing.objects.create(
            seller=self.seller,
            title='Old Laptop',
            description='Already sold laptop',
            category='Electronics & Gadgets',
            listing_type='SELL',
            price=Decimal('15000.00'),
            status='SOLD'
        )

        # 1. Fetch all active listings (public paginated response)
        res = self.client.get('/api/listings/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        payload = res.json()
        self.assertEqual(payload['count'], 3)
        self.assertIsNone(payload['next'])
        self.assertIsNone(payload['previous'])
        ids = [item['id'] for item in payload['results']]
        self.assertEqual(set(ids), {l1.id, l2.id, l3.id})

        # 2. Filter by category
        res_cat = self.client.get('/api/listings/?category=Books%20%26%20Study%20Materials')
        self.assertEqual(res_cat.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in res_cat.json()['results']], [l2.id])

        # 3. Filter by listing_type
        res_rent = self.client.get('/api/listings/?listing_type=RENT')
        self.assertEqual(res_rent.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in res_rent.json()['results']], [l3.id])

        # 4. Search by title/description
        res_search = self.client.get('/api/listings/?search=Kreyszig')
        self.assertEqual(res_search.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in res_search.json()['results']], [l2.id])

        # 5. Price range filtering
        res_range = self.client.get('/api/listings/?min_price=100&max_price=500')
        self.assertEqual(res_range.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in res_range.json()['results']], [l2.id])

        # 6. Sorting lowest_price / highest_price
        res_asc = self.client.get('/api/listings/?sort=lowest_price')
        self.assertEqual([item['id'] for item in res_asc.json()['results']], [l3.id, l2.id, l1.id])

        res_desc = self.client.get('/api/listings/?sort=highest_price')
        self.assertEqual([item['id'] for item in res_desc.json()['results']], [l1.id, l2.id, l3.id])

    def test_my_listings_endpoint(self):
        Listing.objects.create(
            seller=self.seller,
            title='Active Desk Lamp',
            description='LED lamp',
            category='Room Decor',
            listing_type='SELL',
            price=Decimal('250.00'),
            status='ACTIVE'
        )
        Listing.objects.create(
            seller=self.seller,
            title='Sold Kettle',
            description='Electric kettle',
            category='Kitchen & Appliances',
            listing_type='SELL',
            price=Decimal('400.00'),
            status='SOLD'
        )
        Listing.objects.create(
            seller=self.other_user,
            title='Other User Item',
            description='Should not show in seller my-listings',
            category='Miscellaneous',
            listing_type='SELL',
            price=Decimal('100.00'),
            status='ACTIVE'
        )

        # Unauthenticated -> 401
        self.assertEqual(self.client.get('/api/listings/my-listings/').status_code, status.HTTP_401_UNAUTHORIZED)

        # Authenticated -> returns only seller's listings (including SOLD)
        self.client.force_authenticate(user=self.seller)
        res = self.client.get('/api/listings/my-listings/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        titles = {item['title'] for item in res.json()}
        self.assertEqual(titles, {'Active Desk Lamp', 'Sold Kettle'})

    def test_unverified_student_cannot_create_or_edit_listing_but_can_delete_owned(self):
        unverified = User.objects.create_user(
            email='unverified@gmail.com',
            username='unverified_student',
            password='StrongPassword123!',
            mobile_number='9876500099'
        )
        record_user_agreements(unverified)
        owned_listing = Listing.objects.create(
            seller=unverified,
            title='Legacy Listing',
            description='Created before verification enforcement.',
            category='Miscellaneous',
            listing_type='SELL',
            price=Decimal('250.00'),
        )

        self.client.force_authenticate(user=unverified)
        res_create = self.client.post('/api/listings/', {
            'title': 'Blocked Item',
            'description': 'Should fail verification check.',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '100.00',
        }, format='json')
        self.assertEqual(res_create.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_create.json().get('code'), 'student_verification_required')

        res_patch = self.client.patch(f'/api/listings/{owned_listing.id}/', {
            'price': '200.00',
        }, format='json')
        self.assertEqual(res_patch.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_patch.json().get('code'), 'student_verification_required')

        # Public listing serialization exposes seller_verified boolean without leaking university_email
        res_public = self.client.get(f'/api/listings/{owned_listing.id}/')
        self.assertEqual(res_public.status_code, status.HTTP_200_OK)
        pub_data = res_public.json()
        self.assertFalse(pub_data['seller_verified'])
        self.assertNotIn('university_email', pub_data)

        # Unverified owner can still delete their own existing listing for account safety
        res_delete = self.client.delete(f'/api/listings/{owned_listing.id}/')
        self.assertEqual(res_delete.status_code, status.HTTP_204_NO_CONTENT)


class SellerPhoneVisibilityTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.other_uni = University.objects.create(
            name='Other Campus University',
            slug='other-campus-uni',
            city='Delhi',
            state='Delhi',
            is_active=True,
        )

        self.seller = verify_test_user(
            User.objects.create_user(
                email='phoneseller@gmail.com',
                username='phone_seller',
                password='StrongPassword123!',
                mobile_number='9811100001',
            ),
            self.cu,
            'seller.phone@cuchd.in',
        )
        self.buyer_same_uni = verify_test_user(
            User.objects.create_user(
                email='phonebuyer@gmail.com',
                username='phone_buyer',
                password='StrongPassword123!',
                mobile_number='9811100002',
            ),
            self.cu,
            'buyer.phone@cuchd.in',
        )
        self.buyer_other_uni = verify_test_user(
            User.objects.create_user(
                email='otherunibuyer@gmail.com',
                username='other_uni_buyer',
                password='StrongPassword123!',
                mobile_number='9811100003',
            ),
            self.other_uni,
            'buyer@othercampus.edu',
        )
        self.unverified_user = User.objects.create_user(
            email='unverifiedphone@gmail.com',
            username='unverified_phone_user',
            password='StrongPassword123!',
            mobile_number='9811100004',
        )
        record_user_agreements(self.unverified_user)

        self.sell_listing = Listing.objects.create(
            seller=self.seller,
            title='Laptop Stand',
            description='Aluminum laptop stand',
            category='Electronics & Gadgets',
            listing_type='SELL',
            price=Decimal('750.00'),
            show_phone_number=True,
        )
        self.rent_listing = Listing.objects.create(
            seller=self.seller,
            title='DSLR Camera',
            description='Canon EOS DSLR for weekend rent',
            category='Electronics & Gadgets',
            listing_type='RENT',
            rental_price=Decimal('400.00'),
            security_deposit=Decimal('2000.00'),
            show_phone_number=True,
        )
        self.private_listing = Listing.objects.create(
            seller=self.seller,
            title='Private Study Lamp',
            description='Chat only',
            category='Hostel Essentials',
            listing_type='SELL',
            price=Decimal('300.00'),
        )

    def test_default_consent_and_owner_and_non_owner_controls(self):
        # Default ORM show_phone_number is False
        self.assertFalse(self.private_listing.show_phone_number)

        # API creation defaults show_phone_number to False
        self.client.force_authenticate(user=self.seller)
        create_res = self.client.post('/api/listings/', {
            'title': 'Notebook Bundle',
            'description': 'Unused class notebooks',
            'category': 'Books & Study Materials',
            'listing_type': 'SELL',
            'price': '200.00',
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        self.assertFalse(create_res.json()['show_phone_number'])
        self.assertFalse(create_res.json()['phone_contact_available'])

        # Seller without mobile number cannot enable show_phone_number
        no_phone_seller = verify_test_user(
            User.objects.create_user(
                email='nophone@gmail.com',
                username='no_phone_seller',
                password='StrongPassword123!',
                mobile_number=None,
            ),
            self.cu,
            'nophone@cuchd.in',
        )
        self.client.force_authenticate(user=no_phone_seller)
        res_no_phone = self.client.post('/api/listings/', {
            'title': 'Pen Set',
            'description': 'New pens',
            'category': 'Books & Study Materials',
            'listing_type': 'SELL',
            'price': '90.00',
            'show_phone_number': True,
        }, format='json')
        self.assertEqual(res_no_phone.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('show_phone_number', res_no_phone.json())

        # Can create without phone sharing (chat-only)
        res_chat_only = self.client.post('/api/listings/', {
            'title': 'Pen Set',
            'description': 'New pens',
            'category': 'Books & Study Materials',
            'listing_type': 'SELL',
            'price': '90.00',
            'show_phone_number': False,
        }, format='json')
        self.assertEqual(res_chat_only.status_code, status.HTTP_201_CREATED)

        # Non-owner cannot toggle seller's preference
        self.client.force_authenticate(user=self.buyer_same_uni)
        non_owner_patch = self.client.patch(f'/api/listings/{self.private_listing.id}/', {
            'show_phone_number': True,
        }, format='json')
        self.assertEqual(non_owner_patch.status_code, status.HTTP_403_FORBIDDEN)

        # Unverified owner CAN disable phone sharing without re-verifying,
        # but CANNOT enable sharing or edit unrelated fields
        revoke_student_verification(self.seller)
        self.client.force_authenticate(user=self.seller)
        disable_res = self.client.patch(f'/api/listings/{self.sell_listing.id}/', {
            'show_phone_number': False,
        }, format='json')
        self.assertEqual(disable_res.status_code, status.HTTP_200_OK)
        self.assertFalse(disable_res.json()['show_phone_number'])

        enable_blocked = self.client.patch(f'/api/listings/{self.sell_listing.id}/', {
            'show_phone_number': True,
        }, format='json')
        self.assertEqual(enable_blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(enable_blocked.json().get('code'), 'student_verification_required')

        edit_blocked = self.client.patch(f'/api/listings/{self.sell_listing.id}/', {
            'show_phone_number': False,
            'title': 'Tampered Title',
        }, format='json')
        self.assertEqual(edit_blocked.status_code, status.HTTP_403_FORBIDDEN)

    def test_profile_mobile_change_and_removal_revokes_consent_but_preserves_verification(self):
        self.client.force_authenticate(user=self.seller)

        # Updating unrelated profile field (username) preserves show_phone_number=True
        res_username = self.client.patch('/api/accounts/me/', {
            'username': 'phone_seller_renamed',
        }, format='json')
        self.assertEqual(res_username.status_code, status.HTTP_200_OK)
        self.sell_listing.refresh_from_db()
        self.assertTrue(self.sell_listing.show_phone_number)

        # Changing mobile number atomically disables consent and keeps verification
        res_mobile = self.client.patch('/api/accounts/me/', {
            'mobile_number': '9811199999',
        }, format='json')
        self.assertEqual(res_mobile.status_code, status.HTTP_200_OK)
        self.sell_listing.refresh_from_db()
        self.rent_listing.refresh_from_db()
        self.seller.refresh_from_db()
        self.assertFalse(self.sell_listing.show_phone_number)
        self.assertFalse(self.rent_listing.show_phone_number)
        self.assertTrue(self.seller.is_student_verified)

        # Re-enable, then remove mobile number -> revokes consent and keeps verification
        self.sell_listing.show_phone_number = True
        self.sell_listing.save()
        res_remove = self.client.patch('/api/accounts/me/', {
            'mobile_number': None,
        }, format='json')
        self.assertEqual(res_remove.status_code, status.HTTP_200_OK)
        self.sell_listing.refresh_from_db()
        self.seller.refresh_from_db()
        self.assertIsNone(self.seller.mobile_number)
        self.assertFalse(self.sell_listing.show_phone_number)
        self.assertTrue(self.seller.is_student_verified)

    def test_contact_endpoint_eligibility_and_error_matrix(self):
        # 1. Guest -> 401
        res_guest = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_guest.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(res_guest['Cache-Control'], 'private, no-store')

        # 2. Unverified buyer -> 403 student_verification_required
        self.client.force_authenticate(user=self.unverified_user)
        res_unver = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_unver.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_unver.json()['code'], 'student_verification_required')

        # 3. Same-university verified buyer succeeds for SELL and RENT listings
        self.client.force_authenticate(user=self.buyer_same_uni)
        res_sell = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_sell.status_code, status.HTTP_200_OK)
        self.assertEqual(res_sell.json()['mobile_number'], '9811100001')
        self.assertEqual(res_sell['Cache-Control'], 'private, no-store')

        res_rent = self.client.post(f'/api/listings/{self.rent_listing.id}/contact/')
        self.assertEqual(res_rent.status_code, status.HTTP_200_OK)
        self.assertEqual(res_rent.json()['mobile_number'], '9811100001')

        # 4. Different university buyer -> 403 contact_not_available
        self.client.force_authenticate(user=self.buyer_other_uni)
        res_diff_uni = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_diff_uni.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_diff_uni.json()['code'], 'contact_not_available')

        # 5. Disabled phone sharing -> 403
        self.client.force_authenticate(user=self.buyer_same_uni)
        res_priv = self.client.post(f'/api/listings/{self.private_listing.id}/contact/')
        self.assertEqual(res_priv.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_priv.json()['code'], 'contact_not_available')

        # 6. Owner cannot reveal own number
        self.client.force_authenticate(user=self.seller)
        res_self = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_self.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_self.json()['code'], 'contact_not_available')

        # 7. Nonexistent listing -> 404
        self.client.force_authenticate(user=self.buyer_same_uni)
        res_404 = self.client.post('/api/listings/999999/contact/')
        self.assertEqual(res_404.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(res_404.json()['code'], 'listing_not_found')

    @override_settings(
        CONTACT_REVEAL_MAX_PER_MINUTE=50,
        CONTACT_REVEAL_MAX_PER_DAY=50,
    )
    def test_contact_endpoint_blocks_status_inactive_and_revoked_edge_cases(self):
        self.client.force_authenticate(user=self.buyer_same_uni)

        # SOLD, RENTED, INACTIVE listings blocked
        for target_listing, bad_status in [
            (self.sell_listing, Listing.Status.SOLD),
            (self.sell_listing, Listing.Status.INACTIVE),
            (self.rent_listing, Listing.Status.RENTED),
            (self.rent_listing, Listing.Status.INACTIVE),
        ]:
            target_listing.status = bad_status
            target_listing.save()
            res = self.client.post(f'/api/listings/{target_listing.id}/contact/')
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(res.json()['code'], 'contact_not_available')

        self.sell_listing.status = Listing.Status.ACTIVE
        self.sell_listing.save()
        self.rent_listing.status = Listing.Status.ACTIVE
        self.rent_listing.save()

        # Missing seller mobile number
        User.objects.filter(pk=self.seller.pk).update(mobile_number=None)
        res_missing = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_missing.status_code, status.HTTP_403_FORBIDDEN)
        User.objects.filter(pk=self.seller.pk).update(mobile_number='9811100001')

        # Inactive seller
        User.objects.filter(pk=self.seller.pk).update(is_active=False)
        res_inact_seller = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_inact_seller.status_code, status.HTTP_403_FORBIDDEN)
        User.objects.filter(pk=self.seller.pk).update(is_active=True)

        # Inactive buyer
        User.objects.filter(pk=self.buyer_same_uni.pk).update(is_active=False)
        res_inact_buyer = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertIn(res_inact_buyer.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))
        User.objects.filter(pk=self.buyer_same_uni.pk).update(is_active=True)

        # Inactive university
        self.cu.is_active = False
        self.cu.save()
        res_inact_uni = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_inact_uni.status_code, status.HTTP_403_FORBIDDEN)
        self.cu.is_active = True
        self.cu.save()

        # Revoked seller verification
        revoke_student_verification(self.seller)
        res_revoked_seller = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_revoked_seller.status_code, status.HTTP_403_FORBIDDEN)

        # Revoked buyer verification
        verify_test_user(self.seller, self.cu, 'seller.phone@cuchd.in')
        revoke_student_verification(self.buyer_same_uni)
        res_revoked_buyer = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
        self.assertEqual(res_revoked_buyer.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_revoked_buyer.json()['code'], 'student_verification_required')

    def test_privacy_headers_no_leaks_and_spoofing_protection(self):
        # Public listing responses never expose seller's phone number or university email
        res_list = self.client.get('/api/listings/')
        self.assertEqual(res_list.status_code, status.HTTP_200_OK)
        raw_list = str(res_list.json())
        self.assertNotIn('9811100001', raw_list)
        self.assertNotIn('seller.phone@cuchd.in', raw_list)

        res_detail = self.client.get(f'/api/listings/{self.sell_listing.id}/')
        self.assertEqual(res_detail.status_code, status.HTTP_200_OK)
        detail_json = res_detail.json()
        self.assertTrue(detail_json['phone_contact_available'])
        self.assertEqual(detail_json['seller_university'], 'Chandigarh University')
        self.assertNotIn('show_phone_number', detail_json)
        self.assertNotIn('9811100001', str(detail_json))

        # Campus Requests and Chat conversations never expose phone numbers
        CampusRequest.objects.create(
            user=self.seller,
            title='Need Monitor',
            category='Electronics & Gadgets',
            description='24 inch monitor',
        )
        res_req = self.client.get('/api/requests/')
        self.assertNotIn('9811100001', str(res_req.json()))

        conv = Conversation.objects.create(
            buyer=self.buyer_same_uni,
            seller=self.seller,
            listing=self.sell_listing,
            listing_title=self.sell_listing.title,
        )
        self.client.force_authenticate(user=self.buyer_same_uni)
        res_chat = self.client.get(f'/api/chat/conversations/{conv.id}/')
        self.assertNotIn('9811100001', str(res_chat.json()))

        # Spoofed seller_id / buyer_id in contact request body is ignored
        res_contact = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/', {
            'seller_id': self.buyer_other_uni.id,
            'buyer_id': self.seller.id,
            'university_id': self.other_uni.id,
        }, format='json')
        self.assertEqual(res_contact.status_code, status.HTTP_200_OK)
        self.assertEqual(res_contact.json()['mobile_number'], '9811100001')

        # Audit log contains zero phone numbers or emails, and admin is read-only
        reveal_log = ContactRevealLog.objects.get(viewer=self.buyer_same_uni, listing=self.sell_listing)
        field_names = {f.name for f in ContactRevealLog._meta.get_fields()}
        self.assertNotIn('mobile_number', field_names)
        self.assertNotIn('university_email', field_names)
        self.assertIsNotNone(reveal_log.created_at)

        reveal_admin = ContactRevealLogAdmin(ContactRevealLog, AdminSite())
        attempt_admin = ContactAttemptLogAdmin(ContactAttemptLog, AdminSite())
        self.assertFalse(reveal_admin.has_add_permission(None))
        self.assertFalse(reveal_admin.has_change_permission(None))
        self.assertFalse(attempt_admin.has_add_permission(None))
        self.assertFalse(attempt_admin.has_change_permission(None))

    def test_rate_limits_distinct_sellers_and_otp_quota_isolation(self):
        self.client.force_authenticate(user=self.buyer_same_uni)

        # Per-minute limit (3 for test speed) includes unsuccessful/repeated requests
        with override_settings(
            CONTACT_REVEAL_MAX_PER_MINUTE=3,
            CONTACT_REVEAL_MAX_PER_DAY=20,
            CONTACT_REVEAL_MAX_DISTINCT_SELLERS_DAY=10,
        ):
            self.assertEqual(self.client.post(f'/api/listings/{self.sell_listing.id}/contact/').status_code, 200)
            self.assertEqual(self.client.post(f'/api/listings/{self.private_listing.id}/contact/').status_code, 403)
            self.assertEqual(self.client.post(f'/api/listings/{self.sell_listing.id}/contact/').status_code, 200)
            res_limited = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
            self.assertEqual(res_limited.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
            self.assertEqual(res_limited.json()['code'], 'contact_rate_limit_exceeded')
            self.assertIn('Retry-After', res_limited)

        ContactAttemptLog.objects.all().delete()
        ContactRevealLog.objects.all().delete()

        # Distinct seller daily limit vs repeated same seller
        seller_b = verify_test_user(
            User.objects.create_user(
                email='sellerb@gmail.com',
                username='seller_b',
                password='StrongPassword123!',
                mobile_number='9811100010',
            ),
            self.cu,
            'sellerb@cuchd.in',
        )
        listing_b = Listing.objects.create(
            seller=seller_b,
            title='Item B',
            description='Desc B',
            category='Miscellaneous',
            listing_type='SELL',
            price=Decimal('100.00'),
            show_phone_number=True,
        )

        with override_settings(
            CONTACT_REVEAL_MAX_PER_MINUTE=20,
            CONTACT_REVEAL_MAX_PER_DAY=20,
            CONTACT_REVEAL_MAX_DISTINCT_SELLERS_DAY=1,
        ):
            # Reveal seller A listing 1 -> 1 distinct seller used
            self.assertEqual(self.client.post(f'/api/listings/{self.sell_listing.id}/contact/').status_code, 200)
            # Repeat same seller (different listing) does NOT consume extra distinct seller quota
            self.assertEqual(self.client.post(f'/api/listings/{self.rent_listing.id}/contact/').status_code, 200)
            # New distinct seller B hits distinct seller limit -> 429
            res_distinct = self.client.post(f'/api/listings/{listing_b.id}/contact/')
            self.assertEqual(res_distinct.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
            self.assertEqual(res_distinct.json()['code'], 'contact_rate_limit_exceeded')

        ContactAttemptLog.objects.all().delete()

        # Rolling daily cap (20/day tested with override=2)
        with override_settings(
            CONTACT_REVEAL_MAX_PER_MINUTE=20,
            CONTACT_REVEAL_MAX_PER_DAY=2,
            CONTACT_REVEAL_MAX_DISTINCT_SELLERS_DAY=10,
        ):
            self.assertEqual(self.client.post(f'/api/listings/{self.sell_listing.id}/contact/').status_code, 200)
            self.assertEqual(self.client.post(f'/api/listings/{self.sell_listing.id}/contact/').status_code, 200)
            res_day = self.client.post(f'/api/listings/{self.sell_listing.id}/contact/')
            self.assertEqual(res_day.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        # Contact logs do not touch OTP email challenges
        self.assertEqual(StudentVerificationChallenge.objects.count(), 0)

        # Retention cleanup removes expired logs cleanly
        old_ts = timezone.now() - __import__('datetime').timedelta(days=100)
        ContactRevealLog.objects.all().update(created_at=old_ts)
        ContactAttemptLog.objects.all().update(created_at=old_ts)
        cleaned = cleanup_old_contact_logs(retention_days=90)
        self.assertGreaterEqual(cleaned['reveals_deleted'], 1)
        self.assertGreaterEqual(cleaned['attempts_deleted'], 1)


class ContactRateLimitConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller = verify_test_user(
            User.objects.create_user(
                email='concseller@gmail.com',
                username='conc_seller',
                password='StrongPassword123!',
                mobile_number='9822200001',
            ),
            self.cu,
            'concseller@cuchd.in',
        )
        self.buyer = verify_test_user(
            User.objects.create_user(
                email='concbuyer@gmail.com',
                username='conc_buyer',
                password='StrongPassword123!',
                mobile_number='9822200002',
            ),
            self.cu,
            'concbuyer@cuchd.in',
        )
        self.listing = Listing.objects.create(
            seller=self.seller,
            title='Concurrent Listing',
            description='Testing PostgreSQL row locking',
            category='Miscellaneous',
            listing_type='SELL',
            price=Decimal('500.00'),
            show_phone_number=True,
        )

    @override_settings(
        CONTACT_REVEAL_MAX_PER_MINUTE=3,
        CONTACT_REVEAL_MAX_PER_DAY=10,
        CONTACT_REVEAL_MAX_DISTINCT_SELLERS_DAY=10,
    )
    def test_concurrent_contact_requests_cannot_bypass_quota(self):
        def hit_contact(_idx):
            connections.close_all()
            c = APIClient()
            c.force_authenticate(user=self.buyer)
            res = c.post(f'/api/listings/{self.listing.id}/contact/')
            connections.close_all()
            return res.status_code

        with ThreadPoolExecutor(max_workers=6) as pool:
            codes = list(pool.map(hit_contact, range(6)))

        success_count = sum(1 for code in codes if code == status.HTTP_200_OK)
        throttled_count = sum(1 for code in codes if code == status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertEqual(success_count, 3)
        self.assertEqual(throttled_count, 3)
        self.assertEqual(ContactRevealLog.objects.filter(viewer=self.buyer).count(), 3)


def _make_test_image_bytes(fmt='JPEG', size=(800, 600), color=(31, 42, 31), exif_orientation=None):
    buf = io.BytesIO()
    mode = 'RGBA' if fmt == 'PNG' else 'RGB'
    fill = color + (255,) if mode == 'RGBA' and len(color) == 3 else color
    img = Image.new(mode, size, fill)
    # Add visual asymmetry/stripe so aspect/orientation tests can verify pixels
    for x in range(min(40, size[0])):
        for y in range(min(20, size[1])):
            img.putpixel((x, y), (217, 199, 163, 255) if mode == 'RGBA' else (217, 199, 163))

    save_kwargs = {}
    if exif_orientation is not None and fmt == 'JPEG':
        exif = img.getexif()
        exif[274] = exif_orientation  # Orientation tag
        exif[305] = 'SecretCameraModel'
        save_kwargs['exif'] = exif.tobytes()

    img.save(buf, format=fmt, **save_kwargs)
    return buf.getvalue()


class ListingImageUploadTests(TestCase):
    def setUp(self):
        self.media_dir = tempfile.mkdtemp(prefix='cu_marketplace_test_media_')
        self.override = override_settings(
            MEDIA_ROOT=self.media_dir,
            LISTING_IMAGE_UPLOAD_MAX_PER_HOUR=10,
            LISTING_IMAGE_UPLOAD_MAX_PER_DAY=30,
        )
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.addCleanup(lambda: shutil.rmtree(self.media_dir, ignore_errors=True))

        self.client = APIClient()
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller = verify_test_user(
            User.objects.create_user(
                email='imgseller@gmail.com',
                username='img_seller',
                password='StrongPassword123!',
                mobile_number='9833300001',
            ),
            self.cu,
            'imgseller@cuchd.in',
        )
        self.other_user = verify_test_user(
            User.objects.create_user(
                email='imgother@gmail.com',
                username='img_other',
                password='StrongPassword123!',
                mobile_number='9833300002',
            ),
            self.cu,
            'imgother@cuchd.in',
        )
        self.unverified = User.objects.create_user(
            email='imgunver@gmail.com',
            username='img_unverified',
            password='StrongPassword123!',
            mobile_number='9833300003',
        )
        record_user_agreements(self.unverified)

    def test_valid_jpeg_png_webp_sell_rent_compression_orientation_and_metadata_stripping(self):
        self.client.force_authenticate(user=self.seller)

        # 1. JPEG SELL upload with large dimensions (2400x1600) + EXIF orientation=6 (90deg) + metadata
        jpeg_bytes = _make_test_image_bytes(
            fmt='JPEG',
            size=(2400, 1600),
            exif_orientation=6,
        )
        jpeg_file = SimpleUploadedFile('camera.jpg', jpeg_bytes, content_type='image/jpeg')
        res_sell = self.client.post('/api/listings/', {
            'title': 'DSLR Tripod',
            'description': 'Heavy duty tripod',
            'category': 'Electronics & Gadgets',
            'listing_type': 'SELL',
            'price': '1200.00',
            'image': jpeg_file,
        }, format='multipart')
        self.assertEqual(res_sell.status_code, status.HTTP_201_CREATED)
        sell_data = res_sell.json()
        self.assertIsNotNone(sell_data['image_url'])
        self.assertIn('/media/listings/', sell_data['image_url'])
        self.assertTrue(sell_data['image_url'].endswith('.webp'))

        sell_obj = Listing.objects.get(id=sell_data['id'])
        with sell_obj.image.open('rb') as stored_fp:
            with Image.open(stored_fp) as stored_img:
                self.assertEqual(stored_img.format, 'WEBP')
                # Transposed 2400x1600 rotated 90deg -> 1600x2400 scaled to fit 1200x1200 -> 800x1200
                self.assertLessEqual(stored_img.width, 1200)
                self.assertLessEqual(stored_img.height, 1200)
                self.assertEqual(stored_img.width, 800)
                self.assertEqual(stored_img.height, 1200)
                # Metadata stripped
                self.assertEqual(len(stored_img.getexif()), 0)
                self.assertNotIn('exif', stored_img.info)

        # 2. PNG RENT upload (smaller image 500x300 should NOT be upscaled)
        png_file = SimpleUploadedFile(
            'alpha.png',
            _make_test_image_bytes(fmt='PNG', size=(500, 300), color=(62, 90, 63, 180)),
            content_type='image/png',
        )
        res_rent = self.client.post('/api/listings/', {
            'title': 'Study Chair Rent',
            'description': 'Ergonomic mesh chair',
            'category': 'Hostel Essentials',
            'listing_type': 'RENT',
            'rental_price': '50.00',
            'security_deposit': '500.00',
            'image': png_file,
        }, format='multipart')
        self.assertEqual(res_rent.status_code, status.HTTP_201_CREATED)
        rent_obj = Listing.objects.get(id=res_rent.json()['id'])
        with rent_obj.image.open('rb') as fp:
            with Image.open(fp) as stored_rent:
                self.assertEqual(stored_rent.format, 'WEBP')
                self.assertEqual(stored_rent.size, (500, 300))

        # 3. WebP upload + listing without image
        webp_file = SimpleUploadedFile(
            'photo.webp',
            _make_test_image_bytes(fmt='WEBP', size=(640, 480)),
            content_type='image/webp',
        )
        res_webp = self.client.post('/api/listings/', {
            'title': 'WebP Textbook',
            'description': 'Algorithms book',
            'category': 'Books & Study Materials',
            'listing_type': 'SELL',
            'price': '450.00',
            'image': webp_file,
        }, format='multipart')
        self.assertEqual(res_webp.status_code, status.HTTP_201_CREATED)
        self.assertIsNotNone(res_webp.json()['image_url'])

        res_no_img = self.client.post('/api/listings/', {
            'title': 'No Image Listing',
            'description': 'Plain text listing',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '100.00',
        }, format='json')
        self.assertEqual(res_no_img.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(res_no_img.json()['image_url'])

    def test_invalid_uploads_rejected_strictly(self):
        self.client.force_authenticate(user=self.seller)
        base_payload = {
            'title': 'Test Item',
            'description': 'Test description',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '100.00',
        }

        # 1. File > 5 MB
        big_file = SimpleUploadedFile('huge.jpg', b'x' * (5 * 1024 * 1024 + 10), content_type='image/jpeg')
        res_big = self.client.post('/api/listings/', {**base_payload, 'image': big_file}, format='multipart')
        self.assertEqual(res_big.status_code, status.HTTP_400_BAD_REQUEST)

        # 2. Empty file
        empty_file = SimpleUploadedFile('empty.jpg', b'', content_type='image/jpeg')
        res_empty = self.client.post('/api/listings/', {**base_payload, 'image': empty_file}, format='multipart')
        self.assertEqual(res_empty.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. GIF file (even renamed .jpg)
        gif_bytes = _make_test_image_bytes(fmt='GIF', size=(100, 100))
        res_gif = self.client.post('/api/listings/', {
            **base_payload,
            'image': SimpleUploadedFile('fake.jpg', gif_bytes, content_type='image/jpeg'),
        }, format='multipart')
        self.assertEqual(res_gif.status_code, status.HTTP_400_BAD_REQUEST)

        # 4. SVG / PDF / EXE disguised as .png
        for raw, name in [
            (b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'xss.png'),
            (b'%PDF-1.7\n1 0 obj', 'doc.jpg'),
            (b'MZ\x90\x00\x03\x00\x00\x00', 'malware.webp'),
            (b'not-an-image-at-all', 'corrupt.jpg'),
        ]:
            res_bad = self.client.post('/api/listings/', {
                **base_payload,
                'image': SimpleUploadedFile(name, raw, content_type='image/png'),
            }, format='multipart')
            self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)

        # 5. Animated WebP
        f1 = Image.new('RGB', (100, 100), (10, 20, 30))
        f2 = Image.new('RGB', (100, 100), (40, 50, 60))
        anim_buf = io.BytesIO()
        f1.save(anim_buf, format='WEBP', save_all=True, append_images=[f2], duration=100, loop=0)
        res_anim = self.client.post('/api/listings/', {
            **base_payload,
            'image': SimpleUploadedFile('anim.webp', anim_buf.getvalue(), content_type='image/webp'),
        }, format='multipart')
        self.assertEqual(res_anim.status_code, status.HTTP_400_BAD_REQUEST)

        # 6. Multiple image files in a single request
        img1 = SimpleUploadedFile('one.jpg', _make_test_image_bytes(), content_type='image/jpeg')
        img2 = SimpleUploadedFile('two.jpg', _make_test_image_bytes(), content_type='image/jpeg')
        res_multi = self.client.post('/api/listings/', {
            **base_payload,
            'image': [img1, img2],
        }, format='multipart')
        self.assertEqual(res_multi.status_code, status.HTTP_400_BAD_REQUEST)

        # 7. Decompression bomb / excess decoded pixels
        with override_settings(LISTING_IMAGE_MAX_PIXELS=1000):
            bomb_file = SimpleUploadedFile('bomb.png', _make_test_image_bytes(fmt='PNG', size=(100, 100)), content_type='image/png')
            res_bomb = self.client.post('/api/listings/', {**base_payload, 'image': bomb_file}, format='multipart')
            self.assertEqual(res_bomb.status_code, status.HTTP_400_BAD_REQUEST)

        # 8. Client cannot pass arbitrary string path or external URL in JSON
        res_str = self.client.post('/api/listings/', {
            **base_payload,
            'image': 'https://evil.example.com/photo.jpg',
        }, format='json')
        self.assertEqual(res_str.status_code, status.HTTP_400_BAD_REQUEST)

    def test_upload_authorization_and_unverified_owner_removal_safety(self):
        img_file = lambda: SimpleUploadedFile('item.jpg', _make_test_image_bytes(), content_type='image/jpeg')

        # Guest cannot upload
        res_guest = self.client.post('/api/listings/', {
            'title': 'Guest Item',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '100.00',
            'image': img_file(),
        }, format='multipart')
        self.assertEqual(res_guest.status_code, status.HTTP_401_UNAUTHORIZED)

        # Unverified user cannot upload
        self.client.force_authenticate(user=self.unverified)
        res_unver = self.client.post('/api/listings/', {
            'title': 'Unver Item',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '100.00',
            'image': img_file(),
        }, format='multipart')
        self.assertEqual(res_unver.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_unver.json().get('code'), 'student_verification_required')

        # Inactive user cannot upload
        User.objects.filter(pk=self.seller.pk).update(is_active=False)
        self.seller.refresh_from_db()
        self.client.force_authenticate(user=self.seller)
        res_inactive = self.client.post('/api/listings/', {
            'title': 'Inactive Item',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '100.00',
            'image': img_file(),
        }, format='multipart')
        self.assertEqual(res_inactive.status_code, status.HTTP_403_FORBIDDEN)
        User.objects.filter(pk=self.seller.pk).update(is_active=True)
        self.seller.refresh_from_db()

        # Verified seller creates listing with photo
        self.client.force_authenticate(user=self.seller)
        created_res = self.client.post('/api/listings/', {
            'title': 'Owned Photo Item',
            'description': 'Desc',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '300.00',
            'image': img_file(),
        }, format='multipart')
        self.assertEqual(created_res.status_code, status.HTTP_201_CREATED)
        listing_id = created_res.json()['id']

        # Non-owner cannot replace or delete image
        self.client.force_authenticate(user=self.other_user)
        res_other_patch = self.client.patch(f'/api/listings/{listing_id}/', {'image': img_file()}, format='multipart')
        self.assertEqual(res_other_patch.status_code, status.HTTP_403_FORBIDDEN)
        res_other_del = self.client.delete(f'/api/listings/{listing_id}/image/')
        self.assertEqual(res_other_del.status_code, status.HTTP_403_FORBIDDEN)

        # Revoked owner CANNOT upload/replace/edit title, but CAN remove their own image for safety
        revoke_student_verification(self.seller)
        self.client.force_authenticate(user=self.seller)

        res_revoked_replace = self.client.patch(f'/api/listings/{listing_id}/', {'image': img_file()}, format='multipart')
        self.assertEqual(res_revoked_replace.status_code, status.HTTP_403_FORBIDDEN)

        res_revoked_edit = self.client.patch(f'/api/listings/{listing_id}/', {
            'remove_image': True,
            'title': 'Tampered',
        }, format='json')
        self.assertEqual(res_revoked_edit.status_code, status.HTTP_403_FORBIDDEN)

        with self.captureOnCommitCallbacks(execute=True):
            res_revoked_remove = self.client.patch(f'/api/listings/{listing_id}/', {'remove_image': True}, format='json')
        self.assertEqual(res_revoked_remove.status_code, status.HTTP_200_OK)
        self.assertIsNone(res_revoked_remove.json()['image_url'])

    def test_upload_rate_limits_isolated_from_otp_and_contact_quotas(self):
        self.client.force_authenticate(user=self.seller)

        with override_settings(
            LISTING_IMAGE_UPLOAD_MAX_PER_HOUR=2,
            LISTING_IMAGE_UPLOAD_MAX_PER_DAY=5,
        ):
            for idx in range(2):
                img = SimpleUploadedFile(f'u{idx}.jpg', _make_test_image_bytes(), content_type='image/jpeg')
                res = self.client.post('/api/listings/', {
                    'title': f'Rate Item {idx}',
                    'description': 'Desc',
                    'category': 'Miscellaneous',
                    'listing_type': 'SELL',
                    'price': '100.00',
                    'image': img,
                }, format='multipart')
                self.assertEqual(res.status_code, status.HTTP_201_CREATED)

            # 3rd upload in hour hits 429
            img3 = SimpleUploadedFile('u3.jpg', _make_test_image_bytes(), content_type='image/jpeg')
            res3 = self.client.post('/api/listings/', {
                'title': 'Blocked Rate Item',
                'description': 'Desc',
                'category': 'Miscellaneous',
                'listing_type': 'SELL',
                'price': '100.00',
                'image': img3,
            }, format='multipart')
            self.assertEqual(res3.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
            self.assertEqual(res3.json()['code'], 'upload_rate_limit_exceeded')
            self.assertIn('Retry-After', res3)

            # Ordinary listing creation WITHOUT an image is NOT blocked by upload quota!
            res_no_img = self.client.post('/api/listings/', {
                'title': 'Plain Item No Image',
                'description': 'Desc',
                'category': 'Miscellaneous',
                'listing_type': 'SELL',
                'price': '100.00',
            }, format='json')
            self.assertEqual(res_no_img.status_code, status.HTTP_201_CREATED)

        # Upload limits never touched OTP or contact reveal quotas
        self.assertEqual(StudentVerificationChallenge.objects.count(), 0)
        self.assertEqual(ContactRevealLog.objects.count(), 0)


class ListingImageLifecycleConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.media_dir = tempfile.mkdtemp(prefix='cu_marketplace_conc_media_')
        self.override = override_settings(
            MEDIA_ROOT=self.media_dir,
            LISTING_IMAGE_UPLOAD_MAX_PER_HOUR=20,
            LISTING_IMAGE_UPLOAD_MAX_PER_DAY=50,
        )
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.addCleanup(lambda: shutil.rmtree(self.media_dir, ignore_errors=True))

        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller = verify_test_user(
            User.objects.create_user(
                email='lifeseller@gmail.com',
                username='life_seller',
                password='StrongPassword123!',
                mobile_number='9844400001',
            ),
            self.cu,
            'lifeseller@cuchd.in',
        )

    def test_image_lifecycle_replacement_failure_preservation_and_deletion_cleanup(self):
        client = APIClient()
        client.force_authenticate(user=self.seller)

        # 1. Create with image1
        img1 = SimpleUploadedFile('v1.jpg', _make_test_image_bytes(color=(10, 20, 30)), content_type='image/jpeg')
        res1 = client.post('/api/listings/', {
            'title': 'Lifecycle Item',
            'description': 'Testing file lifecycle',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '250.00',
            'image': img1,
        }, format='multipart')
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        listing = Listing.objects.get(id=res1.json()['id'])
        storage = listing.image.storage
        name1 = listing.image.name
        self.assertTrue(storage.exists(name1))

        # 2. Unrelated update (omitting image) preserves existing image
        res_price = client.patch(f'/api/listings/{listing.id}/', {'price': '275.00'}, format='json')
        self.assertEqual(res_price.status_code, status.HTTP_200_OK)
        listing.refresh_from_db()
        self.assertEqual(listing.image.name, name1)
        self.assertTrue(storage.exists(name1))

        # 3. Failed invalid replacement preserves old image and writes no extra files
        bad_img = SimpleUploadedFile('bad.jpg', b'corrupted', content_type='image/jpeg')
        res_bad = client.patch(f'/api/listings/{listing.id}/', {'image': bad_img}, format='multipart')
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)
        listing.refresh_from_db()
        self.assertEqual(listing.image.name, name1)
        self.assertTrue(storage.exists(name1))

        # 4. Failed DB save cleans up newly written file and preserves old file
        img_fail = SimpleUploadedFile('dbfail.jpg', _make_test_image_bytes(color=(90, 90, 90)), content_type='image/jpeg')
        with patch.object(Listing, 'save', side_effect=RuntimeError('Simulated DB error')):
            with self.assertRaises(RuntimeError):
                client.patch(f'/api/listings/{listing.id}/', {'image': img_fail}, format='multipart')
        listing.refresh_from_db()
        self.assertEqual(listing.image.name, name1)
        self.assertTrue(storage.exists(name1))

        # 5. Valid replacement deletes old image after commit
        img2 = SimpleUploadedFile('v2.png', _make_test_image_bytes(fmt='PNG', color=(50, 120, 70)), content_type='image/png')
        res_rep = client.patch(f'/api/listings/{listing.id}/', {'image': img2}, format='multipart')
        self.assertEqual(res_rep.status_code, status.HTTP_200_OK)
        listing.refresh_from_db()
        name2 = listing.image.name
        self.assertNotEqual(name1, name2)
        self.assertFalse(storage.exists(name1))
        self.assertTrue(storage.exists(name2))

        # 6. Deleting listing cleans up current stored image after commit
        res_del = client.delete(f'/api/listings/{listing.id}/')
        self.assertEqual(res_del.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(storage.exists(name2))

    def test_concurrent_image_replacements_leave_single_clean_file(self):
        client = APIClient()
        client.force_authenticate(user=self.seller)
        init_img = SimpleUploadedFile('init.jpg', _make_test_image_bytes(), content_type='image/jpeg')
        res = client.post('/api/listings/', {
            'title': 'Concurrent Photo Listing',
            'description': 'Testing concurrent PATCH',
            'category': 'Miscellaneous',
            'listing_type': 'SELL',
            'price': '400.00',
            'image': init_img,
        }, format='multipart')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        listing = Listing.objects.get(id=res.json()['id'])
        storage = listing.image.storage

        def replace_photo(idx):
            connections.close_all()
            c = APIClient()
            c.force_authenticate(user=self.seller)
            f = SimpleUploadedFile(f'conc_{idx}.jpg', _make_test_image_bytes(color=(idx * 40 % 255, 80, 90)), content_type='image/jpeg')
            r = c.patch(f'/api/listings/{listing.id}/', {'image': f}, format='multipart')
            connections.close_all()
            return r.status_code

        with ThreadPoolExecutor(max_workers=4) as pool:
            codes = list(pool.map(replace_photo, range(4)))

        self.assertTrue(all(code == status.HTTP_200_OK for code in codes))
        listing.refresh_from_db()
        self.assertTrue(bool(listing.image))
        self.assertTrue(storage.exists(listing.image.name))

        # Only the final winning file remains in listings/ media folder!
        _, files = storage.listdir('listings')
        self.assertEqual(len(files), 1)
        self.assertEqual(f"listings/{files[0]}", listing.image.name)


class MyListingsAndEditTests(TestCase):
    def setUp(self):
        self.media_dir = tempfile.mkdtemp(prefix='cu_marketplace_mylistings_')
        self.override = override_settings(MEDIA_ROOT=self.media_dir)
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.addCleanup(lambda: shutil.rmtree(self.media_dir, ignore_errors=True))

        self.client = APIClient()
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.owner = verify_test_user(
            User.objects.create_user(
                email='mlowner@gmail.com',
                username='ml_owner',
                password='StrongPassword123!',
                mobile_number='9855500001',
            ),
            self.cu,
            'mlowner@cuchd.in',
        )
        self.other = verify_test_user(
            User.objects.create_user(
                email='mlother@gmail.com',
                username='ml_other',
                password='StrongPassword123!',
                mobile_number='9855500002',
            ),
            self.cu,
            'mlother@cuchd.in',
        )

    def test_my_listings_isolation_auth_and_all_statuses(self):
        # Guest rejected
        self.assertEqual(self.client.get('/api/listings/my-listings/').status_code, status.HTTP_401_UNAUTHORIZED)

        l_active = Listing.objects.create(
            seller=self.owner, title='Active Sell', description='Desc',
            category='Miscellaneous', listing_type='SELL', price=Decimal('100.00'), status='ACTIVE',
        )
        l_sold = Listing.objects.create(
            seller=self.owner, title='Sold Sell', description='Desc',
            category='Miscellaneous', listing_type='SELL', price=Decimal('200.00'), status='SOLD',
        )
        l_rented = Listing.objects.create(
            seller=self.owner, title='Rented Rent', description='Desc',
            category='Hostel Essentials', listing_type='RENT', rental_price=Decimal('50.00'),
            security_deposit=Decimal('500.00'), status='RENTED',
        )
        l_inactive = Listing.objects.create(
            seller=self.owner, title='Inactive Item', description='Desc',
            category='Miscellaneous', listing_type='SELL', price=Decimal('300.00'), status='INACTIVE',
        )
        other_listing = Listing.objects.create(
            seller=self.other, title='Other Seller Item', description='Desc',
            category='Miscellaneous', listing_type='SELL', price=Decimal('400.00'), status='ACTIVE',
        )

        self.client.force_authenticate(user=self.owner)
        res = self.client.get(f'/api/listings/my-listings/?seller_id={self.other.id}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        returned_ids = {item['id'] for item in res.json()}
        self.assertEqual(returned_ids, {l_active.id, l_sold.id, l_rented.id, l_inactive.id})
        self.assertNotIn(other_listing.id, returned_ids)

    def test_edit_sell_rent_validation_status_compatibility_and_preservation(self):
        self.client.force_authenticate(user=self.owner)

        img_file = SimpleUploadedFile('edit_init.jpg', _make_test_image_bytes(), content_type='image/jpeg')
        sell_res = self.client.post('/api/listings/', {
            'title': 'Edit Sell Book',
            'description': 'Original desc',
            'category': 'Books & Study Materials',
            'listing_type': 'SELL',
            'price': '350.00',
            'show_phone_number': True,
            'image': img_file,
        }, format='multipart')
        self.assertEqual(sell_res.status_code, status.HTTP_201_CREATED)
        sell_id = sell_res.json()['id']
        orig_image_url = sell_res.json()['image_url']
        self.assertIsNotNone(orig_image_url)

        rent_obj = Listing.objects.create(
            seller=self.owner,
            title='Edit Rent Cycle',
            description='Cycle desc',
            category='Cycles & Mobility',
            listing_type='RENT',
            rental_price=Decimal('80.00'),
            security_deposit=Decimal('800.00'),
            show_phone_number=True,
        )

        # 1. Valid SELL edit preserving omitted image and omitted phone-sharing preference
        res_edit_sell = self.client.patch(f'/api/listings/{sell_id}/', {
            'title': 'Updated Sell Book',
            'price': '425.00',
            'seller': self.other.id,
            'seller_id': self.other.id,
        }, format='json')
        self.assertEqual(res_edit_sell.status_code, status.HTTP_200_OK)
        sell_data = res_edit_sell.json()
        self.assertEqual(sell_data['title'], 'Updated Sell Book')
        self.assertEqual(Decimal(sell_data['price']), Decimal('425.00'))
        self.assertEqual(sell_data['seller_id'], self.owner.id)
        self.assertEqual(sell_data['image_url'], orig_image_url)
        self.assertTrue(sell_data['show_phone_number'])

        # 2. Valid RENT edit
        res_edit_rent = self.client.patch(f'/api/listings/{rent_obj.id}/', {
            'rental_price': '95.00',
            'security_deposit': '0.00',
            'description': 'Updated cycle description',
        }, format='json')
        self.assertEqual(res_edit_rent.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(res_edit_rent.json()['rental_price']), Decimal('95.00'))
        self.assertEqual(Decimal(res_edit_rent.json()['security_deposit']), Decimal('0.00'))
        self.assertTrue(res_edit_rent.json()['show_phone_number'])

        # 3. Invalid prices rejected
        self.assertEqual(
            self.client.patch(f'/api/listings/{sell_id}/', {'price': '0.00'}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(f'/api/listings/{rent_obj.id}/', {'rental_price': '-10.00'}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(f'/api/listings/{rent_obj.id}/', {'security_deposit': '-1.00'}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # 4. Incompatible status & listing_type transitions rejected on backend
        bad_sell_status = self.client.patch(f'/api/listings/{sell_id}/', {'status': 'RENTED'}, format='json')
        self.assertEqual(bad_sell_status.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('status', bad_sell_status.json())

        bad_rent_status = self.client.patch(f'/api/listings/{rent_obj.id}/', {'status': 'SOLD'}, format='json')
        self.assertEqual(bad_rent_status.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('status', bad_rent_status.json())

        # 5. Valid status transition hides from public Marketplace while preserving chat history
        buyer = self.other
        conv = Conversation.objects.create(
            buyer=buyer,
            seller=self.owner,
            listing_id=sell_id,
            listing_title='Updated Sell Book',
        )
        Message.objects.create(
            conversation=conv,
            sender=buyer,
            content='Is this book still available?',
        )
        res_sold = self.client.patch(f'/api/listings/{sell_id}/', {'status': 'SOLD'}, format='json')
        self.assertEqual(res_sold.status_code, status.HTTP_200_OK)

        public_ids = {item['id'] for item in self.client.get('/api/listings/').json()['results']}
        self.assertNotIn(sell_id, public_ids)
        self.assertIn(rent_obj.id, public_ids)

        # Chat conversation remains accessible after listing marked SOLD
        self.client.force_authenticate(user=buyer)
        chat_res = self.client.get(f'/api/chat/conversations/{conv.id}/')
        self.assertEqual(chat_res.status_code, status.HTTP_200_OK)
        self.assertEqual(chat_res.json()['listing_status'], 'SOLD')

        # Revoking profile mobile number revokes consent, and omitting show_phone_number preserves False
        self.client.force_authenticate(user=self.owner)
        self.client.patch('/api/accounts/me/', {'mobile_number': '9855599999'}, format='json')
        sell_obj_after = Listing.objects.get(id=sell_id)
        self.assertFalse(sell_obj_after.show_phone_number)
        res_omit_phone = self.client.patch(f'/api/listings/{sell_id}/', {'title': 'Title After Revoke'}, format='json')
        self.assertEqual(res_omit_phone.status_code, status.HTTP_200_OK)
        self.assertFalse(res_omit_phone.json()['show_phone_number'])

        # 6. Non-owner cannot edit, change status, or delete
        self.client.force_authenticate(user=buyer)
        self.assertEqual(
            self.client.patch(f'/api/listings/{sell_id}/', {'title': 'Hacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(f'/api/listings/{sell_id}/', {'status': 'ACTIVE'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(f'/api/listings/{sell_id}/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 7. Unverified owner cannot edit content/status, but retains privacy, image removal, and deletion
        revoke_student_verification(self.owner)
        self.client.force_authenticate(user=self.owner)
        self.assertEqual(
            self.client.patch(f'/api/listings/{sell_id}/', {'title': 'Unver Edit'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(f'/api/listings/{sell_id}/', {'status': 'ACTIVE'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        res_priv_off = self.client.patch(f'/api/listings/{sell_id}/', {'show_phone_number': False}, format='json')
        self.assertEqual(res_priv_off.status_code, status.HTTP_200_OK)
        self.assertFalse(res_priv_off.json()['show_phone_number'])

        with self.captureOnCommitCallbacks(execute=True):
            res_img_rem = self.client.delete(f'/api/listings/{sell_id}/image/')
        self.assertEqual(res_img_rem.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.client.delete(f'/api/listings/{sell_id}/').status_code, status.HTTP_204_NO_CONTENT)

        # Chat conversation & messages remain intact after listing deletion (listing -> SET_NULL)
        conv.refresh_from_db()
        self.assertIsNone(conv.listing)
        self.assertEqual(conv.listing_title, 'Updated Sell Book')
        self.assertEqual(conv.messages.count(), 1)


class WishlistAPITests(TestCase):
    def setUp(self):
        self.media_dir = tempfile.mkdtemp(prefix='cu_marketplace_wishlist_')
        self.override = override_settings(MEDIA_ROOT=self.media_dir)
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.addCleanup(lambda: shutil.rmtree(self.media_dir, ignore_errors=True))

        self.client = APIClient()
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller = verify_test_user(
            User.objects.create_user(
                email='wlseller@gmail.com',
                username='wl_seller',
                password='StrongPassword123!',
                mobile_number='9866600001',
            ),
            self.cu,
            'wlseller@cuchd.in',
        )
        self.buyer_verified = verify_test_user(
            User.objects.create_user(
                email='wlbuyer@gmail.com',
                username='wl_buyer',
                password='StrongPassword123!',
                mobile_number='9866600002',
            ),
            self.cu,
            'wlbuyer@cuchd.in',
        )
        self.buyer_unverified = User.objects.create_user(
            email='wlunver@gmail.com',
            username='wl_unverified',
            password='StrongPassword123!',
            mobile_number='9866600003',
        )
        record_user_agreements(self.buyer_unverified)

        self.sell_listing = Listing.objects.create(
            seller=self.seller,
            title='Graphing Calculator',
            description='Private seller notes',
            category='Electronics & Gadgets',
            listing_type='SELL',
            price=Decimal('950.00'),
            show_phone_number=True,
        )
        self.rent_listing = Listing.objects.create(
            seller=self.seller,
            title='Electric Kettle Rent',
            description='Hostel kettle',
            category='Hostel Essentials',
            listing_type='RENT',
            rental_price=Decimal('45.00'),
            security_deposit=Decimal('400.00'),
        )
        self.sold_listing = Listing.objects.create(
            seller=self.seller,
            title='Already Sold Chair',
            description='Sold',
            category='Hostel Essentials',
            listing_type='SELL',
            price=Decimal('500.00'),
            status='SOLD',
        )

    def test_wishlist_auth_unverified_and_isolation(self):
        # 1. Guests rejected across all Wishlist endpoints
        self.assertEqual(self.client.get('/api/listings/wishlist/').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get('/api/listings/wishlist/ids/').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post(f'/api/listings/wishlist/{self.sell_listing.id}/').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.delete(f'/api/listings/wishlist/{self.sell_listing.id}/').status_code, status.HTTP_401_UNAUTHORIZED)

        # 2. Authenticated UNVERIFIED user CAN save & remove listings
        self.client.force_authenticate(user=self.buyer_unverified)
        res_unver_save = self.client.post(f'/api/listings/wishlist/{self.sell_listing.id}/')
        self.assertEqual(res_unver_save.status_code, status.HTTP_201_CREATED)
        res_unver_ids = self.client.get('/api/listings/wishlist/ids/')
        self.assertEqual(res_unver_ids.status_code, status.HTTP_200_OK)
        self.assertEqual(res_unver_ids.json()['listing_ids'], [self.sell_listing.id])

        # 3. Verified user has completely isolated Wishlist and cannot see or delete buyer_unverified's items
        self.client.force_authenticate(user=self.buyer_verified)
        res_ver_list = self.client.get(f'/api/listings/wishlist/?user_id={self.buyer_unverified.id}')
        self.assertEqual(res_ver_list.status_code, status.HTTP_200_OK)
        self.assertEqual(res_ver_list.json()['count'], 0)
        self.client.delete(f'/api/listings/wishlist/{self.sell_listing.id}/')
        self.assertTrue(Wishlist.objects.filter(user=self.buyer_unverified, listing=self.sell_listing).exists())

        # 4. Inactive account blocked
        User.objects.filter(pk=self.buyer_verified.pk).update(is_active=False)
        self.buyer_verified.refresh_from_db()
        self.client.force_authenticate(user=self.buyer_verified)
        self.assertIn(
            self.client.get('/api/listings/wishlist/').status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )
        User.objects.filter(pk=self.buyer_verified.pk).update(is_active=True)

    def test_save_remove_idempotency_and_validation_rules(self):
        self.client.force_authenticate(user=self.buyer_verified)

        # Save SELL & RENT listings
        res1 = self.client.post(f'/api/listings/wishlist/{self.sell_listing.id}/')
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        res2 = self.client.post(f'/api/listings/wishlist/{self.rent_listing.id}/')
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED)

        # Repeated save is idempotent -> HTTP 200, no duplicate row
        res_dup = self.client.post(f'/api/listings/wishlist/{self.sell_listing.id}/')
        self.assertEqual(res_dup.status_code, status.HTTP_200_OK)
        self.assertEqual(Wishlist.objects.filter(user=self.buyer_verified, listing=self.sell_listing).count(), 1)

        # Retrieve IDs & full list
        ids_res = self.client.get('/api/listings/wishlist/ids/')
        self.assertEqual(ids_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ids_res.json()['count'], 2)
        self.assertEqual(set(ids_res.json()['listing_ids']), {self.sell_listing.id, self.rent_listing.id})

        # Cannot save nonexistent listing
        self.assertEqual(self.client.post('/api/listings/wishlist/999999/').status_code, status.HTTP_404_NOT_FOUND)

        # Cannot save unavailable (SOLD) listing
        res_sold = self.client.post(f'/api/listings/wishlist/{self.sold_listing.id}/')
        self.assertEqual(res_sold.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res_sold.json()['code'], 'listing_not_available')

        # Seller cannot save their own listing
        self.client.force_authenticate(user=self.seller)
        res_own = self.client.post(f'/api/listings/wishlist/{self.sell_listing.id}/')
        self.assertEqual(res_own.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res_own.json()['code'], 'cannot_save_own_listing')

        # Remove does NOT delete listing, and repeated DELETE is idempotent 204
        self.client.force_authenticate(user=self.buyer_verified)
        del_res1 = self.client.delete(f'/api/listings/wishlist/{self.sell_listing.id}/')
        self.assertEqual(del_res1.status_code, status.HTTP_204_NO_CONTENT)
        del_res2 = self.client.delete(f'/api/listings/wishlist/{self.sell_listing.id}/')
        self.assertEqual(del_res2.status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(Listing.objects.filter(pk=self.sell_listing.id).exists())

        # Database unique constraint prevents duplicates at model level
        Wishlist.objects.create(user=self.buyer_verified, listing=self.sell_listing)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Wishlist.objects.create(user=self.buyer_verified, listing=self.sell_listing)

    def test_wishlist_dynamic_updates_availability_privacy_and_n_plus_one(self):
        # Seller attaches image and buyer saves listing
        self.client.force_authenticate(user=self.seller)
        img1 = SimpleUploadedFile('wl1.jpg', _make_test_image_bytes(), content_type='image/jpeg')
        res_upload = self.client.patch(f'/api/listings/{self.sell_listing.id}/', {'image': img1}, format='multipart')
        self.assertEqual(res_upload.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.buyer_verified)
        self.client.post(f'/api/listings/wishlist/{self.sell_listing.id}/')
        self.client.post(f'/api/listings/wishlist/{self.rent_listing.id}/')

        # Price, title, and photo replacement reflect dynamically without leaking private fields
        self.client.force_authenticate(user=self.seller)
        img2 = SimpleUploadedFile('wl2.png', _make_test_image_bytes(fmt='PNG', color=(50, 90, 50)), content_type='image/png')
        patch_res = self.client.patch(f'/api/listings/{self.sell_listing.id}/', {
            'title': 'Updated Calculator Pro',
            'price': '875.00',
            'image': img2,
        }, format='multipart')
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.sell_listing.refresh_from_db()

        self.client.force_authenticate(user=self.buyer_verified)
        # Bounded query count check (1 legal agreement check + 1 select_related Wishlist query)
        with self.assertNumQueries(2):
            wl_res = self.client.get('/api/listings/wishlist/')
        self.assertEqual(wl_res.status_code, status.HTTP_200_OK)
        wl_data = wl_res.json()
        self.assertEqual(wl_data['count'], 2)
        calc_entry = next(x for x in wl_data['results'] if x['listing_id'] == self.sell_listing.id)
        self.assertEqual(calc_entry['title'], 'Updated Calculator Pro')
        self.assertEqual(calc_entry['price'], '875.00')
        self.assertTrue(calc_entry['is_available'])
        self.assertIsNotNone(calc_entry['image_url'])
        # Never leaks seller private fields
        raw_text = str(wl_data)
        self.assertNotIn('9866600001', raw_text)
        self.assertNotIn('wlseller@cuchd.in', raw_text)
        self.assertNotIn('Private seller notes', raw_text)

        # SOLD / RENTED redact price & image; INACTIVE & suspended seller also redact title & category
        self.sell_listing.status = Listing.Status.SOLD
        self.sell_listing.save()
        self.rent_listing.status = Listing.Status.RENTED
        self.rent_listing.save()

        wl_unavail = self.client.get('/api/listings/wishlist/').json()['results']
        sold_entry = next(x for x in wl_unavail if x['listing_id'] == self.sell_listing.id)
        rented_entry = next(x for x in wl_unavail if x['listing_id'] == self.rent_listing.id)
        self.assertFalse(sold_entry['is_available'])
        self.assertEqual(sold_entry['status'], 'SOLD')
        self.assertIsNone(sold_entry['price'])
        self.assertIsNone(sold_entry['image_url'])
        self.assertFalse(rented_entry['is_available'])
        self.assertEqual(rented_entry['status'], 'RENTED')
        self.assertIsNone(rented_entry['rental_price'])

        # INACTIVE hides even title/category
        self.sell_listing.status = Listing.Status.INACTIVE
        self.sell_listing.save()
        inactive_entry = next(
            x for x in self.client.get('/api/listings/wishlist/').json()['results']
            if x['listing_id'] == self.sell_listing.id
        )
        self.assertEqual(inactive_entry['status'], 'INACTIVE')
        self.assertEqual(inactive_entry['title'], 'Unavailable Listing')
        self.assertIsNone(inactive_entry['category'])
        self.assertIsNone(inactive_entry['price'])
        self.assertIsNone(inactive_entry['image_url'])

        # Reactivating restores available state
        self.sell_listing.status = Listing.Status.ACTIVE
        self.sell_listing.save()
        restored = next(
            x for x in self.client.get('/api/listings/wishlist/').json()['results']
            if x['listing_id'] == self.sell_listing.id
        )
        self.assertTrue(restored['is_available'])
        self.assertEqual(restored['title'], 'Updated Calculator Pro')

        # Suspended seller hides availability and listing details
        User.objects.filter(pk=self.seller.pk).update(is_active=False)
        suspended_entry = next(
            x for x in self.client.get('/api/listings/wishlist/').json()['results']
            if x['listing_id'] == self.sell_listing.id
        )
        self.assertFalse(suspended_entry['is_available'])
        self.assertEqual(suspended_entry['title'], 'Unavailable Listing')
        User.objects.filter(pk=self.seller.pk).update(is_active=True)

        # Removing unavailable item works cleanly, and deleting listing cascades Wishlist entry
        self.assertEqual(self.client.delete(f'/api/listings/wishlist/{self.rent_listing.id}/').status_code, 204)
        self.sell_listing.delete()
        self.assertEqual(self.client.get('/api/listings/wishlist/').json()['count'], 0)

    def test_wishlist_limit_idempotent_at_limit_and_admin_config(self):
        l3 = Listing.objects.create(
            seller=self.seller, title='Third Item', description='Desc',
            category='Miscellaneous', listing_type='SELL', price=Decimal('150.00'),
        )
        self.client.force_authenticate(user=self.buyer_verified)

        with override_settings(WISHLIST_MAX_ITEMS=2):
            self.assertEqual(self.client.post(f'/api/listings/wishlist/{self.sell_listing.id}/').status_code, 201)
            self.assertEqual(self.client.post(f'/api/listings/wishlist/{self.rent_listing.id}/').status_code, 201)

            # Repeated save of an already saved item succeeds (200) even at limit!
            self.assertEqual(self.client.post(f'/api/listings/wishlist/{self.sell_listing.id}/').status_code, 200)

            # New item exceeds limit -> 400 wishlist_limit_exceeded
            res_over = self.client.post(f'/api/listings/wishlist/{l3.id}/')
            self.assertEqual(res_over.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertEqual(res_over.json()['code'], 'wishlist_limit_exceeded')

            # Lowered limit keeps existing saved items accessible and removable, freeing capacity
            with override_settings(WISHLIST_MAX_ITEMS=1):
                self.assertEqual(self.client.get('/api/listings/wishlist/').json()['count'], 2)
                self.assertEqual(self.client.delete(f'/api/listings/wishlist/{self.sell_listing.id}/').status_code, 204)
                self.assertEqual(self.client.get('/api/listings/wishlist/').json()['count'], 1)

            # Capacity freed -> can save l3 under limit=2
            self.assertEqual(self.client.post(f'/api/listings/wishlist/{l3.id}/').status_code, 201)

        wl_admin = WishlistAdmin(Wishlist, AdminSite())
        self.assertNotIn('mobile_number', wl_admin.list_display)
        self.assertNotIn('university_email', wl_admin.list_display)


class WishlistConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller = verify_test_user(
            User.objects.create_user(
                email='wlconcseller@gmail.com',
                username='wl_conc_seller',
                password='StrongPassword123!',
                mobile_number='9877700001',
            ),
            self.cu,
            'wlconcseller@cuchd.in',
        )
        self.buyer = verify_test_user(
            User.objects.create_user(
                email='wlconcbuyer@gmail.com',
                username='wl_conc_buyer',
                password='StrongPassword123!',
                mobile_number='9877700002',
            ),
            self.cu,
            'wlconcbuyer@cuchd.in',
        )
        self.listings = [
            Listing.objects.create(
                seller=self.seller,
                title=f'Conc Item {i}',
                description='Concurrent wishlist test',
                category='Miscellaneous',
                listing_type='SELL',
                price=Decimal('100.00') + i,
            )
            for i in range(6)
        ]

    def test_concurrent_duplicate_saves_and_limit_enforcement(self):
        target_id = self.listings[0].id

        def save_same(_idx):
            connections.close_all()
            c = APIClient()
            c.force_authenticate(user=self.buyer)
            r = c.post(f'/api/listings/wishlist/{target_id}/')
            connections.close_all()
            return r.status_code

        with ThreadPoolExecutor(max_workers=5) as pool:
            dup_codes = list(pool.map(save_same, range(5)))

        self.assertTrue(all(code in (200, 201) for code in dup_codes))
        self.assertEqual(Wishlist.objects.filter(user=self.buyer, listing_id=target_id).count(), 1)
        Wishlist.objects.filter(user=self.buyer).delete()

        # Concurrent distinct saves cannot exceed WISHLIST_MAX_ITEMS=3
        with override_settings(WISHLIST_MAX_ITEMS=3):
            def save_distinct(listing_obj):
                connections.close_all()
                c = APIClient()
                c.force_authenticate(user=self.buyer)
                r = c.post(f'/api/listings/wishlist/{listing_obj.id}/')
                connections.close_all()
                return r.status_code

            with ThreadPoolExecutor(max_workers=6) as pool:
                limit_codes = list(pool.map(save_distinct, self.listings))

        self.assertEqual(sum(1 for c in limit_codes if c == 201), 3)
        self.assertEqual(sum(1 for c in limit_codes if c == 400), 3)
        self.assertEqual(Wishlist.objects.filter(user=self.buyer).count(), 3)


class ListingPaginationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.university, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={
                'name': 'Chandigarh University',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': True,
            },
        )
        self.seller_a = verify_test_user(
            User.objects.create_user(
                email='pgseller1@student.edu',
                username='pg_seller_1',
                password='StrongPassword123!',
                mobile_number='9877700001',
            ),
            self.university,
            'pgseller1@cuchd.in',
        )
        self.seller_b = verify_test_user(
            User.objects.create_user(
                email='pgseller2@student.edu',
                username='pg_seller_2',
                password='StrongPassword123!',
                mobile_number='9877700002',
            ),
            self.university,
            'pgseller2@cuchd.in',
        )
        self.suspended_seller = verify_test_user(
            User.objects.create_user(
                email='pgsuspended@student.edu',
                username='pg_suspended',
                password='StrongPassword123!',
                mobile_number='9877700003',
                is_active=False,
            ),
            self.university,
            'pgsuspended@cuchd.in',
        )
        self.viewer_unverified = User.objects.create_user(
            email='pgviewer@gmail.com',
            username='pg_viewer',
            password='StrongPassword123!',
        )
        record_user_agreements(self.viewer_unverified)

    def _seed_listings(self, total_sell=20, total_rent=10):
        sell_items = []
        for idx in range(total_sell):
            cat = 'Books & Study Materials' if idx % 2 == 0 else 'Electronics & Gadgets'
            sell_items.append(
                Listing.objects.create(
                    seller=self.seller_a if idx % 2 == 0 else self.seller_b,
                    title=f'Sell Item {idx:02d}' + (' Quantum' if idx == 0 else ''),
                    description='Textbook for campus' if idx == 0 else f'Description {idx}',
                    category=cat,
                    listing_type=Listing.ListingType.SELL,
                    price=Decimal(f'{100 + idx * 50}.00'),
                    show_phone_number=True,
                )
            )

        rent_items = []
        for idx in range(total_rent):
            rent_items.append(
                Listing.objects.create(
                    seller=self.seller_a,
                    title=f'Rent Gear {idx:02d}',
                    description=f'Rental gear {idx}',
                    category='Cycles & Mobility',
                    listing_type=Listing.ListingType.RENT,
                    rental_price=Decimal(f'{40 + idx * 10}.00'),
                    security_deposit=Decimal('500.00'),
                )
            )

        # Excluded listings (SOLD, RENTED, INACTIVE, suspended seller)
        Listing.objects.create(
            seller=self.seller_a,
            title='Hidden Sold Item',
            description='Should never appear publicly',
            category='Miscellaneous',
            listing_type=Listing.ListingType.SELL,
            price=Decimal('999.00'),
            status=Listing.Status.SOLD,
        )
        Listing.objects.create(
            seller=self.seller_a,
            title='Hidden Rented Item',
            description='Should never appear publicly',
            category='Cycles & Mobility',
            listing_type=Listing.ListingType.RENT,
            rental_price=Decimal('80.00'),
            security_deposit=Decimal('300.00'),
            status=Listing.Status.RENTED,
        )
        Listing.objects.create(
            seller=self.seller_a,
            title='Hidden Inactive Item',
            description='Should never appear publicly',
            category='Miscellaneous',
            listing_type=Listing.ListingType.SELL,
            price=Decimal('500.00'),
            status=Listing.Status.INACTIVE,
        )
        Listing.objects.create(
            seller=self.suspended_seller,
            title='Suspended Seller Listing',
            description='Hidden due to suspended account',
            category='Miscellaneous',
            listing_type=Listing.ListingType.SELL,
            price=Decimal('250.00'),
            status=Listing.Status.ACTIVE,
        )
        return sell_items, rent_items

    @override_settings(ALLOWED_HOSTS=['testserver', 'localhost', '127.0.0.1', 'marketplace.cuchd.in'])
    def test_empty_dataset_default_pages_custom_and_max_page_size(self):
        # Empty dataset returns count 0 and empty results
        empty_res = self.client.get('/api/listings/')
        self.assertEqual(empty_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            empty_res.json(),
            {'count': 0, 'next': None, 'previous': None, 'results': []},
        )

        # Seed 27 active listings (20 SELL + 7 RENT) plus 4 excluded listings
        self._seed_listings(total_sell=20, total_rent=7)

        # Default page size = 12 (guest access with custom HTTP_HOST)
        p1 = self.client.get('/api/listings/', HTTP_HOST='marketplace.cuchd.in')
        self.assertEqual(p1.status_code, status.HTTP_200_OK)
        p1_data = p1.json()
        self.assertEqual(p1_data['count'], 27)
        self.assertEqual(len(p1_data['results']), 12)
        self.assertIsNone(p1_data['previous'])
        self.assertIn('marketplace.cuchd.in/api/listings/?page=2', p1_data['next'])
        self.assertNotIn('localhost', p1_data['next'])

        # Page 2 returns next 12 with valid next & previous
        p2 = self.client.get('/api/listings/?page=2')
        p2_data = p2.json()
        self.assertEqual(len(p2_data['results']), 12)
        self.assertIsNotNone(p2_data['next'])
        self.assertIsNotNone(p2_data['previous'])

        # Page 3 (last page) returns remaining 3 and next=None
        p3 = self.client.get('/api/listings/?page=3')
        p3_data = p3.json()
        self.assertEqual(len(p3_data['results']), 3)
        self.assertIsNone(p3_data['next'])
        self.assertIsNotNone(p3_data['previous'])

        # Zero overlap across pages and exact union of 27 IDs
        ids_p1 = [item['id'] for item in p1_data['results']]
        ids_p2 = [item['id'] for item in p2_data['results']]
        ids_p3 = [item['id'] for item in p3_data['results']]
        self.assertEqual(len(set(ids_p1 + ids_p2 + ids_p3)), 27)

        # Custom page_size=1 minimum works, and excessive page_size=200 caps at 50 max
        min_size_res = self.client.get('/api/listings/?page_size=1')
        self.assertEqual(min_size_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(min_size_res.json()['results']), 1)

        # Seed 30 more active listings -> total 57 active listings to test max_page_size=50 cap
        for i in range(30):
            Listing.objects.create(
                seller=self.seller_b,
                title=f'Extra {i}',
                description='Bulk item',
                category='Miscellaneous',
                listing_type=Listing.ListingType.SELL,
                price=Decimal('200.00'),
            )
        capped_res = self.client.get('/api/listings/?page_size=250')
        self.assertEqual(capped_res.status_code, status.HTTP_200_OK)
        self.assertEqual(capped_res.json()['count'], 57)
        self.assertEqual(len(capped_res.json()['results']), 50)

        # Invalid/zero/negative page_size -> 400 (never 500); invalid/out-of-range page -> 404 (never 500)
        for bad_size in ('0', '-5', 'abc', '1.5'):
            bad_res = self.client.get(f'/api/listings/?page_size={bad_size}')
            self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        for bad_page in ('0', '-2', 'abc', '999'):
            bad_res = self.client.get(f'/api/listings/?page={bad_page}')
            self.assertEqual(bad_res.status_code, status.HTTP_404_NOT_FOUND)

    def test_filtering_search_sorting_deterministic_tiebreak_and_price_validation(self):
        sell_items, rent_items = self._seed_listings(total_sell=18, total_rent=15)

        # Combined filtering happens BEFORE pagination across entire eligible dataset
        books_p1 = self.client.get('/api/listings/?category=Books%20%26%20Study%20Materials&page_size=4&page=1')
        self.assertEqual(books_p1.status_code, status.HTTP_200_OK)
        self.assertEqual(books_p1.json()['count'], 9)
        self.assertTrue(all(x['category'] == 'Books & Study Materials' for x in books_p1.json()['results']))

        # RENT-only pagination never mixes SELL listings
        rent_p1 = self.client.get('/api/listings/?type=RENT&page=1')
        rent_p2 = self.client.get('/api/listings/?listing_type=RENT&page=2')
        self.assertEqual(rent_p1.json()['count'], 15)
        self.assertEqual(len(rent_p1.json()['results']), 12)
        self.assertEqual(len(rent_p2.json()['results']), 3)
        self.assertTrue(all(x['listing_type'] == 'RENT' for x in rent_p1.json()['results'] + rent_p2.json()['results']))

        # Search operates across entire queryset even if item was on older page
        search_res = self.client.get('/api/listings/?search=Quantum')
        self.assertEqual(search_res.json()['count'], 1)
        self.assertEqual(search_res.json()['results'][0]['id'], sell_items[0].id)

        # Price range filter + lowest_price sorting across pages
        low_p1 = self.client.get('/api/listings/?min_price=100&max_price=400&sort=lowest_price&page_size=4&page=1').json()
        low_p2 = self.client.get('/api/listings/?min_price=100&max_price=400&sort=lowest_price&page_size=4&page=2').json()
        combined_prices = [
            Decimal(x['price'] if x['listing_type'] == 'SELL' else x['rental_price'])
            for x in (low_p1['results'] + low_p2['results'])
        ]
        self.assertEqual(combined_prices, sorted(combined_prices))

        # Identical timestamps AND identical prices produce strict deterministic ordering across pages (tiebreak -id)
        shared_ts = timezone.now()
        tie_items = [
            Listing.objects.create(
                seller=self.seller_a,
                title=f'Tie Item {i}',
                description='Identical price & time',
                category='Room Decor',
                listing_type=Listing.ListingType.SELL,
                price=Decimal('333.00'),
            )
            for i in range(6)
        ]
        Listing.objects.filter(id__in=[x.id for x in tie_items]).update(created_at=shared_ts)
        tie_p1 = self.client.get('/api/listings/?category=Room%20Decor&sort=lowest_price&page_size=3&page=1').json()
        tie_p2 = self.client.get('/api/listings/?category=Room%20Decor&sort=lowest_price&page_size=3&page=2').json()
        returned_tie_ids = [x['id'] for x in (tie_p1['results'] + tie_p2['results'])]
        self.assertEqual(returned_tie_ids, sorted([x.id for x in tie_items], reverse=True))

        # Invalid & non-finite price inputs return 400 (never 500)
        for query in (
            'min_price=NaN',
            'max_price=Infinity',
            'min_price=-Infinity',
            'min_price=abc',
            'min_price=-10',
            'max_price=-5',
            'min_price=500&max_price=100',
        ):
            err_res = self.client.get(f'/api/listings/?{query}')
            self.assertEqual(err_res.status_code, status.HTTP_400_BAD_REQUEST, msg=f'Expected 400 for {query}')

    def test_visibility_privacy_and_bounded_query_count(self):
        self._seed_listings(total_sell=16, total_rent=10)

        # Unauthenticated, unverified, and verified buyers all browse cleanly without leaking private fields
        for auth_user in (None, self.viewer_unverified, self.seller_b):
            self.client.force_authenticate(user=auth_user)
            res = self.client.get('/api/listings/?page_size=25')
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            raw = str(res.json())
            self.assertNotIn('Hidden Sold Item', raw)
            self.assertNotIn('Hidden Rented Item', raw)
            self.assertNotIn('Hidden Inactive Item', raw)
            self.assertNotIn('Suspended Seller Listing', raw)
            self.assertNotIn('9877700001', raw)
            self.assertNotIn('pgseller1@cuchd.in', raw)

        # Query count stays identically bounded at 2 queries (COUNT + SELECT) for page_size=5 and page_size=25
        self.client.force_authenticate(user=None)
        with self.assertNumQueries(2):
            res_small = self.client.get('/api/listings/?page=1&page_size=5')
        self.assertEqual(res_small.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_small.json()['results']), 5)

        with self.assertNumQueries(2):
            res_large = self.client.get('/api/listings/?page=1&page_size=25')
        self.assertEqual(res_large.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_large.json()['results']), 25)

    def test_pagination_performance_benchmark_1000_listings(self):
        from listings.serializers import ListingSerializer

        Listing.objects.bulk_create([
            Listing(
                seller=self.seller_a if i % 2 == 0 else self.seller_b,
                title=f'Benchmark Campus Listing {i:04d}',
                description='Structured test listing payload for before-and-after pagination measurement.',
                category='Electronics & Gadgets' if i % 2 == 0 else 'Books & Study Materials',
                listing_type=Listing.ListingType.SELL,
                price=Decimal(f'{150 + (i % 50) * 10}.00'),
                status=Listing.Status.ACTIVE,
            )
            for i in range(1000)
        ])

        # Baseline (unpaginated full serialization of all 1,000 eligible rows)
        t0 = time.perf_counter()
        with CaptureQueriesContext(connection) as unpaginated_ctx:
            full_qs = list(
                Listing.objects
                .filter(status=Listing.Status.ACTIVE, seller__is_active=True)
                .select_related('seller', 'seller__university')
                .order_by('-created_at', '-id')
            )
            full_bytes = len(json.dumps(ListingSerializer(full_qs, many=True).data).encode('utf-8'))
        unpaginated_ms = (time.perf_counter() - t0) * 1000.0

        # Paginated (GET /api/listings/?page=1&page_size=12 on same 1,000 rows)
        self.client.force_authenticate(user=None)
        t1 = time.perf_counter()
        with CaptureQueriesContext(connection) as paginated_ctx:
            res = self.client.get('/api/listings/?page=1&page_size=12')
        paginated_ms = (time.perf_counter() - t1) * 1000.0

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        data = res.json()
        self.assertEqual(data['count'], 1000)
        self.assertEqual(len(data['results']), 12)
        paginated_bytes = len(res.content)

        self.assertLess(paginated_bytes, full_bytes)
        self.assertEqual(len(paginated_ctx), 2)
        print(
            f"\nBENCHMARK_1000: "
            f"unpaginated={{items:{len(full_qs)},bytes:{full_bytes},queries:{len(unpaginated_ctx)},ms:{unpaginated_ms:.2f}}} "
            f"paginated={{items:{len(data['results'])},bytes:{paginated_bytes},queries:{len(paginated_ctx)},ms:{paginated_ms:.2f}}}"
        )

    def test_seller_id_filtering_pagination_privacy_and_validation(self):
        self._seed_listings(total_sell=18, total_rent=10)
        # seller_a gets even sell_items (9) + all rent_items (10) = 19 active listings; seller_b gets 9 active listings

        # Filters strictly to seller_a's active listings, paginated (12 + 7 = 19)
        p1 = self.client.get(f'/api/listings/?seller_id={self.seller_a.id}&page=1')
        p2 = self.client.get(f'/api/listings/?seller_id={self.seller_a.id}&page=2')
        self.assertEqual(p1.status_code, status.HTTP_200_OK)
        self.assertEqual(p1.json()['count'], 19)
        self.assertEqual(len(p1.json()['results']), 12)
        self.assertEqual(len(p2.json()['results']), 7)
        all_returned = p1.json()['results'] + p2.json()['results']
        self.assertTrue(all(item['seller_id'] == self.seller_a.id for item in all_returned))
        self.assertTrue(all(item['status'] == 'ACTIVE' for item in all_returned))

        # Combined seller_id + listing_type + search + sort
        rent_only = self.client.get(
            f'/api/listings/?seller_id={self.seller_a.id}&listing_type=RENT&sort=lowest_price'
        ).json()
        self.assertEqual(rent_only['count'], 10)
        self.assertTrue(all(x['listing_type'] == 'RENT' and x['seller_id'] == self.seller_a.id for x in rent_only['results']))

        search_only = self.client.get(
            f'/api/listings/?seller_id={self.seller_a.id}&search=Quantum'
        ).json()
        self.assertEqual(search_only['count'], 1)
        self.assertEqual(search_only['results'][0]['seller_id'], self.seller_a.id)

        # Suspended and nonexistent sellers return empty results (never leaking suspended listings)
        suspended_res = self.client.get(f'/api/listings/?seller_id={self.suspended_seller.id}')
        self.assertEqual(suspended_res.status_code, status.HTTP_200_OK)
        self.assertEqual(suspended_res.json()['count'], 0)
        self.assertEqual(suspended_res.json()['results'], [])

        overflow_res = self.client.get('/api/listings/?seller_id=99999999999999999999999')
        self.assertEqual(overflow_res.status_code, status.HTTP_200_OK)
        self.assertEqual(overflow_res.json()['count'], 0)

        # Malformed, zero, negative, and lookup-like seller_id values return 400 (never 500)
        for bad_id in ('0', '-1', 'abc', '1.5', '1__gt'):
            bad_res = self.client.get(f'/api/listings/?seller_id={bad_id}')
            self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST, msg=f'Expected 400 for {bad_id}')

        # Query count stays bounded at 2 regardless of page size
        with self.assertNumQueries(2):
            res_small = self.client.get(f'/api/listings/?seller_id={self.seller_a.id}&page_size=5')
        self.assertEqual(len(res_small.json()['results']), 5)
        with self.assertNumQueries(2):
            res_large = self.client.get(f'/api/listings/?seller_id={self.seller_a.id}&page_size=15')
        self.assertEqual(len(res_large.json()['results']), 15)
