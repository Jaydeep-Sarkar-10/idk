from decimal import Decimal
from django.test import TestCase
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework import status

from accounts.agreement_service import record_user_agreements
from accounts.models import University
from campus_requests.models import Request as CampusRequest
from listings.models import Listing
from chat.models import Conversation

User = get_user_model()


def verify_test_user(user, uni, uni_email):
    user.university = uni
    user.university_email = uni_email
    user.is_student_verified = True
    user.student_verified_at = timezone.now()
    user.save()
    record_user_agreements(user)
    return user


class CampusRequestAPITests(TestCase):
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
        self.requester = verify_test_user(
            User.objects.create_user(
                email='requester@student.edu',
                username='requester_student',
                password='StrongPassword123!',
                mobile_number='9876511111'
            ),
            self.university,
            'requester.test@cuchd.in',
        )
        self.helper = verify_test_user(
            User.objects.create_user(
                email='helper@student.edu',
                username='helper_student',
                password='StrongPassword123!',
                mobile_number='9876522222'
            ),
            self.university,
            'helper.test@cuchd.in',
        )
        self.third_user = verify_test_user(
            User.objects.create_user(
                email='third@student.edu',
                username='third_student',
                password='StrongPassword123!',
                mobile_number='9876533333'
            ),
            self.university,
            'third.test@cuchd.in',
        )

    def test_unauthenticated_request_creation_rejected(self):
        res = self.client.post('/api/requests/', {
            'title': 'Looking for a bicycle',
            'category': 'Cycles & Mobility',
            'description': 'Need a cycle for daily campus commute.',
            'min_budget': '2000.00',
            'max_budget': '3000.00',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_authenticated_request_creation_and_user_spoofing_prevention(self):
        self.client.force_authenticate(user=self.requester)
        res = self.client.post('/api/requests/', {
            'user': self.helper.id,
            'user_id': self.helper.id,
            'status': 'CLOSED',
            'title': 'Looking for a second-hand bicycle',
            'category': 'Cycles & Mobility',
            'description': 'Need a bicycle in good condition for daily campus travel.',
            'min_budget': '2000.00',
            'max_budget': '3000.00',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        data = res.json()

        self.assertEqual(data['user_id'], self.requester.id)
        self.assertEqual(data['requester_username'], self.requester.username)
        self.assertEqual(data['status'], 'OPEN')
        self.assertEqual(Decimal(data['min_budget']), Decimal('2000.00'))
        self.assertEqual(Decimal(data['max_budget']), Decimal('3000.00'))
        self.assertNotIn('email', data)
        self.assertNotIn('mobile_number', data)

    def test_invalid_budget_validation(self):
        self.client.force_authenticate(user=self.requester)

        # Negative min_budget
        res1 = self.client.post('/api/requests/', {
            'title': 'Calc',
            'category': 'Electronics & Gadgets',
            'description': 'Need calculator',
            'min_budget': '-100.00',
        }, format='json')
        self.assertEqual(res1.status_code, status.HTTP_400_BAD_REQUEST)

        # Negative max_budget
        res2 = self.client.post('/api/requests/', {
            'title': 'Calc',
            'category': 'Electronics & Gadgets',
            'description': 'Need calculator',
            'max_budget': '-50.00',
        }, format='json')
        self.assertEqual(res2.status_code, status.HTTP_400_BAD_REQUEST)

        # min_budget > max_budget
        res3 = self.client.post('/api/requests/', {
            'title': 'Calc',
            'category': 'Electronics & Gadgets',
            'description': 'Need calculator',
            'min_budget': '1500.00',
            'max_budget': '1000.00',
        }, format='json')
        self.assertEqual(res3.status_code, status.HTTP_400_BAD_REQUEST)

        # Empty title / description / invalid category
        res4 = self.client.post('/api/requests/', {
            'title': '   ',
            'category': 'Nonexistent Category',
            'description': '',
        }, format='json')
        self.assertEqual(res4.status_code, status.HTTP_400_BAD_REQUEST)

    def test_request_listing_filtering_search_and_detail(self):
        r1 = CampusRequest.objects.create(
            user=self.requester,
            title='Second-hand Bicycle',
            description='Need geared bicycle for hostel commute',
            category='Cycles & Mobility',
            min_budget=Decimal('2000.00'),
            max_budget=Decimal('3000.00'),
            status='OPEN'
        )
        r2 = CampusRequest.objects.create(
            user=self.helper,
            title='Casio Scientific Calculator',
            description='Looking for fx-991EX for semester exams',
            category='Electronics & Gadgets',
            min_budget=Decimal('500.00'),
            max_budget=Decimal('800.00'),
            status='OPEN'
        )
        r_closed = CampusRequest.objects.create(
            user=self.requester,
            title='Old Kettle Needed',
            description='Already found one',
            category='Kitchen & Appliances',
            status='CLOSED'
        )

        # Public list returns only OPEN requests, newest first
        res = self.client.get('/api/requests/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = [item['id'] for item in res.json()['results']]
        self.assertEqual(ids, [r2.id, r1.id])
        self.assertNotIn(r_closed.id, ids)

        # Category filter
        res_cat = self.client.get('/api/requests/?category=Cycles%20%26%20Mobility')
        self.assertEqual([i['id'] for i in res_cat.json()['results']], [r1.id])

        # Search in title & description
        res_search = self.client.get('/api/requests/?search=semester')
        self.assertEqual([i['id'] for i in res_search.json()['results']], [r2.id])

        # Budget filtering
        res_budget = self.client.get('/api/requests/?min_budget=1500')
        self.assertEqual([i['id'] for i in res_budget.json()['results']], [r1.id])

        # Detail retrieval for OPEN request
        res_detail = self.client.get(f'/api/requests/{r1.id}/')
        self.assertEqual(res_detail.status_code, status.HTTP_200_OK)
        self.assertEqual(res_detail.json()['title'], 'Second-hand Bicycle')

        # Detail retrieval for CLOSED request: 404 to non-owner, 200 to owner
        self.assertEqual(self.client.get(f'/api/requests/{r_closed.id}/').status_code, status.HTTP_404_NOT_FOUND)
        self.client.force_authenticate(user=self.requester)
        self.assertEqual(self.client.get(f'/api/requests/{r_closed.id}/').status_code, status.HTTP_200_OK)

    def test_owner_only_update_delete_and_fulfilled_closed_behavior(self):
        req = CampusRequest.objects.create(
            user=self.requester,
            title='Mini Drafter Needed',
            description='For engineering drawing lab',
            category='Lab & Engineering Equipment',
            min_budget=Decimal('200.00'),
            max_budget=Decimal('400.00'),
        )

        # Unauthenticated PATCH/DELETE -> 401
        self.assertEqual(
            self.client.patch(f'/api/requests/{req.id}/', {'status': 'FULFILLED'}, format='json').status_code,
            status.HTTP_401_UNAUTHORIZED
        )

        # Non-owner PATCH/DELETE -> 403
        self.client.force_authenticate(user=self.helper)
        self.assertEqual(
            self.client.patch(f'/api/requests/{req.id}/', {'status': 'FULFILLED'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN
        )
        self.assertEqual(
            self.client.delete(f'/api/requests/{req.id}/').status_code,
            status.HTTP_403_FORBIDDEN
        )

        # Owner PATCH with invalid partial budget (min > existing max) -> 400
        self.client.force_authenticate(user=self.requester)
        res_bad_budget = self.client.patch(
            f'/api/requests/{req.id}/',
            {'min_budget': '600.00'},
            format='json'
        )
        self.assertEqual(res_bad_budget.status_code, status.HTTP_400_BAD_REQUEST)

        # Owner marks FULFILLED -> disappears from open feed, stays in my-requests
        res_fulfill = self.client.patch(
            f'/api/requests/{req.id}/',
            {'status': 'FULFILLED'},
            format='json'
        )
        self.assertEqual(res_fulfill.status_code, status.HTTP_200_OK)
        self.assertEqual(res_fulfill.json()['status'], 'FULFILLED')

        public_ids = [i['id'] for i in self.client.get('/api/requests/').json()['results']]
        self.assertNotIn(req.id, public_ids)

        my_res = self.client.get('/api/requests/my-requests/')
        self.assertEqual(my_res.status_code, status.HTTP_200_OK)
        self.assertEqual([i['id'] for i in my_res.json()], [req.id])
        self.assertEqual(my_res.json()[0]['status'], 'FULFILLED')

        # Owner marks CLOSED -> still in my-requests
        res_close = self.client.patch(
            f'/api/requests/{req.id}/',
            {'status': 'CLOSED'},
            format='json'
        )
        self.assertEqual(res_close.status_code, status.HTTP_200_OK)
        self.assertEqual(res_close.json()['status'], 'CLOSED')

        # Owner DELETE -> 204
        res_del = self.client.delete(f'/api/requests/{req.id}/')
        self.assertEqual(res_del.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(CampusRequest.objects.filter(id=req.id).exists())

    def test_chat_integration_for_request_and_existing_listing_chat_preserved(self):
        campus_req = CampusRequest.objects.create(
            user=self.requester,
            title='Looking for Study Table',
            description='Need foldable hostel study table',
            category='Hostel Essentials',
            max_budget=Decimal('700.00')
        )
        listing = Listing.objects.create(
            seller=self.helper,
            title='Study Table For Sale',
            description='Wooden foldable table',
            category='Hostel Essentials',
            listing_type='SELL',
            price=Decimal('650.00')
        )

        # 1. Owner cannot contact themselves via their own request
        self.client.force_authenticate(user=self.requester)
        res_self = self.client.post('/api/chat/conversations/', {
            'request_id': campus_req.id,
        }, format='json')
        self.assertEqual(res_self.status_code, status.HTTP_400_BAD_REQUEST)

        # 2. Mismatched other_user_id rejected
        self.client.force_authenticate(user=self.helper)
        res_mismatch = self.client.post('/api/chat/conversations/', {
            'request_id': campus_req.id,
            'other_user_id': self.third_user.id,
        }, format='json')
        self.assertEqual(res_mismatch.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Cannot pass both listing_id and request_id simultaneously
        res_both = self.client.post('/api/chat/conversations/', {
            'request_id': campus_req.id,
            'listing_id': listing.id,
        }, format='json')
        self.assertEqual(res_both.status_code, status.HTTP_400_BAD_REQUEST)

        # 4. Helper contacts requester for the request -> creates conversation
        res_req_chat = self.client.post('/api/chat/conversations/', {
            'request_id': campus_req.id,
            'other_user_id': self.requester.id,
        }, format='json')
        self.assertEqual(res_req_chat.status_code, status.HTTP_201_CREATED)
        conv_data = res_req_chat.json()
        self.assertEqual(conv_data['request_id'], campus_req.id)
        self.assertEqual(conv_data['request_title'], 'Looking for Study Table')
        self.assertIsNone(conv_data['listing_id'])
        self.assertEqual(conv_data['other_user']['username'], self.requester.username)

        conv_obj = Conversation.objects.get(id=conv_data['id'])
        self.assertEqual(conv_obj.buyer_id, self.requester.id)
        self.assertEqual(conv_obj.seller_id, self.helper.id)

        # 5. Repeating returns the exact same conversation (no duplicate)
        res_req_chat_dup = self.client.post('/api/chat/conversations/', {
            'request_id': campus_req.id,
        }, format='json')
        self.assertEqual(res_req_chat_dup.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_req_chat_dup.json()['id'], conv_data['id'])

        # 6. Existing listing-based chat between the same two users still works independently!
        self.client.force_authenticate(user=self.requester)
        res_list_chat = self.client.post('/api/chat/conversations/', {
            'listing_id': listing.id,
        }, format='json')
        self.assertEqual(res_list_chat.status_code, status.HTTP_201_CREATED)
        self.assertNotEqual(res_list_chat.json()['id'], conv_data['id'])
        self.assertEqual(res_list_chat.json()['listing_id'], listing.id)
        self.assertIsNone(res_list_chat.json()['request_id'])

    def test_unverified_student_cannot_create_or_edit_request_but_can_delete_owned(self):
        unverified = User.objects.create_user(
            email='unverified_req@gmail.com',
            username='unverified_req_student',
            password='StrongPassword123!',
            mobile_number='9876599999'
        )
        record_user_agreements(unverified)
        legacy_req = CampusRequest.objects.create(
            user=unverified,
            title='Legacy Request',
            category='Miscellaneous',
            description='Need item',
        )

        self.client.force_authenticate(user=unverified)
        res_create = self.client.post('/api/requests/', {
            'title': 'Blocked Request',
            'category': 'Miscellaneous',
            'description': 'Should fail verification',
        }, format='json')
        self.assertEqual(res_create.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_create.json().get('code'), 'student_verification_required')

        res_patch = self.client.patch(f'/api/requests/{legacy_req.id}/', {
            'title': 'Updated Legacy',
        }, format='json')
        self.assertEqual(res_patch.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_patch.json().get('code'), 'student_verification_required')

        res_public = self.client.get(f'/api/requests/{legacy_req.id}/')
        self.assertEqual(res_public.status_code, status.HTTP_200_OK)
        self.assertFalse(res_public.json()['requester_verified'])
        self.assertNotIn('university_email', res_public.json())

        res_delete = self.client.delete(f'/api/requests/{legacy_req.id}/')
        self.assertEqual(res_delete.status_code, status.HTTP_204_NO_CONTENT)
