from decimal import Decimal
from django.test import TestCase
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework import status

from accounts.models import University
from listings.models import Listing

User = get_user_model()


def verify_test_user(user, uni, uni_email):
    user.university = uni
    user.university_email = uni_email
    user.is_student_verified = True
    user.student_verified_at = timezone.now()
    user.save()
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

        # 1. Fetch all active listings (public)
        res = self.client.get('/api/listings/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = [item['id'] for item in res.json()]
        self.assertEqual(set(ids), {l1.id, l2.id, l3.id})

        # 2. Filter by category
        res_cat = self.client.get('/api/listings/?category=Books%20%26%20Study%20Materials')
        self.assertEqual(res_cat.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in res_cat.json()], [l2.id])

        # 3. Filter by listing_type
        res_rent = self.client.get('/api/listings/?listing_type=RENT')
        self.assertEqual(res_rent.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in res_rent.json()], [l3.id])

        # 4. Search by title/description
        res_search = self.client.get('/api/listings/?search=Kreyszig')
        self.assertEqual(res_search.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in res_search.json()], [l2.id])

        # 5. Price range filtering
        res_range = self.client.get('/api/listings/?min_price=100&max_price=500')
        self.assertEqual(res_range.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in res_range.json()], [l2.id])

        # 6. Sorting lowest_price / highest_price
        res_asc = self.client.get('/api/listings/?sort=lowest_price')
        self.assertEqual([item['id'] for item in res_asc.json()], [l3.id, l2.id, l1.id])

        res_desc = self.client.get('/api/listings/?sort=highest_price')
        self.assertEqual([item['id'] for item in res_desc.json()], [l1.id, l2.id, l3.id])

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
