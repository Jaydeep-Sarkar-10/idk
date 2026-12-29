import smtplib
from unittest.mock import patch

from django.core import mail
from django.test import TestCase, TransactionTestCase, override_settings

from accounts.email_service import (
    EmailConfigurationError,
    EmailDeliveryError,
    send_email,
    validate_email_configuration,
)


class EmailServiceTests(TestCase):
    def test_send_plain_and_html_email_uses_test_outbox(self):
        sent_count = send_email(
            subject='Verify your campus email',
            recipient_email='student@cuchd.in',
            message='Your CUmarketplace verification code is 123456.',
            html_message='<p>Your CUmarketplace verification code is <strong>123456</strong>.</p>',
        )
        self.assertEqual(sent_count, 1)
        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertEqual(msg.subject, 'Verify your campus email')
        self.assertEqual(msg.to, ['student@cuchd.in'])
        self.assertIn('CUmarketplace', msg.from_email)
        self.assertEqual(len(msg.alternatives), 1)
        self.assertEqual(msg.alternatives[0][1], 'text/html')

    def test_invalid_recipient_email_rejected(self):
        with self.assertRaises(EmailDeliveryError) as ctx:
            send_email(
                subject='Test',
                recipient_email='not-an-email',
                message='Hello',
            )
        self.assertEqual(ctx.exception.code, 'invalid_recipient')
        self.assertEqual(len(mail.outbox), 0)

    def test_empty_subject_or_message_rejected(self):
        with self.assertRaises(EmailDeliveryError) as ctx1:
            send_email(subject='  ', recipient_email='student@cuchd.in', message='Hello')
        self.assertEqual(ctx1.exception.code, 'invalid_subject')

        with self.assertRaises(EmailDeliveryError) as ctx2:
            send_email(subject='Hello', recipient_email='student@cuchd.in', message='   ')
        self.assertEqual(ctx2.exception.code, 'invalid_message')

    @override_settings(
        MAILERS={
            'default': {
                'BACKEND': 'django.core.mail.backends.smtp.EmailBackend',
                'OPTIONS': {
                    'host': 'smtp.gmail.com',
                    'port': 587,
                    'username': '',
                    'password': '',
                    'use_tls': True,
                    'use_ssl': False,
                    'timeout': 10,
                },
            }
        }
    )
    def test_missing_smtp_credentials_raises_configuration_error(self):
        with self.assertRaises(EmailConfigurationError) as ctx:
            validate_email_configuration()
        self.assertEqual(ctx.exception.code, 'smtp_credentials_missing')

        with self.assertRaises(EmailConfigurationError):
            send_email(
                subject='Test',
                recipient_email='student@cuchd.in',
                message='Test body',
            )

    @override_settings(
        MAILERS={
            'default': {
                'BACKEND': 'django.core.mail.backends.smtp.EmailBackend',
                'OPTIONS': {
                    'host': 'smtp.gmail.com',
                    'port': 587,
                    'username': 'project@gmail.com',
                    'password': 'secret-app-password-value',
                    'use_tls': True,
                    'use_ssl': False,
                    'timeout': 10,
                },
            }
        }
    )
    def test_smtp_failures_are_sanitized_without_leaking_credentials(self):
        with patch('accounts.email_service.EmailMultiAlternatives.send') as mock_send:
            mock_send.side_effect = smtplib.SMTPAuthenticationError(535, b'5.7.8 Username and Password not accepted')
            with self.assertRaises(EmailDeliveryError) as ctx:
                send_email(
                    subject='OTP',
                    recipient_email='student@cuchd.in',
                    message='Code',
                )
            self.assertEqual(ctx.exception.code, 'smtp_auth_failed')
            self.assertNotIn('secret-app-password-value', str(ctx.exception))

        with patch('accounts.email_service.EmailMultiAlternatives.send') as mock_send:
            mock_send.side_effect = TimeoutError('timed out')
            with self.assertRaises(EmailDeliveryError) as ctx2:
                send_email(
                    subject='OTP',
                    recipient_email='student@cuchd.in',
                    message='Code',
                )
            self.assertEqual(ctx2.exception.code, 'smtp_timeout')

        with patch('accounts.email_service.EmailMultiAlternatives.send') as mock_send:
            mock_send.side_effect = OSError('Network is unreachable')
            with self.assertRaises(EmailDeliveryError) as ctx3:
                send_email(
                    subject='OTP',
                    recipient_email='student@cuchd.in',
                    message='Code',
                )
            self.assertEqual(ctx3.exception.code, 'smtp_connection_error')


import re
from datetime import timedelta
from django.contrib.admin.sites import AdminSite
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from accounts.admin import (
    StudentVerificationChallengeAdmin,
    revoke_selected_student_verifications,
)
from accounts.models import (
    StudentVerificationChallenge,
    University,
    UniversityEmailDomain,
    VerificationAttemptLog,
)
from accounts.verification_service import (
    issue_verification_otp,
    revoke_student_verification,
)

User = get_user_model()


class StudentVerificationTests(TestCase):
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
        UniversityEmailDomain.objects.get_or_create(
            domain='cuchd.in',
            defaults={'university': self.cu, 'is_active': True},
        )
        from accounts.agreement_service import record_user_agreements
        self.user = User.objects.create_user(
            email='personal.user@gmail.com',
            username='cu_student',
            password='StrongPassword123!',
            mobile_number='9876501111',
        )
        self.other_user = User.objects.create_user(
            email='other.user@gmail.com',
            username='cu_other',
            password='StrongPassword123!',
            mobile_number='9876502222',
        )
        record_user_agreements(self.user)
        record_user_agreements(self.other_user)

    def _extract_otp_from_outbox(self, index=-1):
        msg = mail.outbox[index]
        match = re.search(r'\b(\d{6})\b', msg.body)
        self.assertIsNotNone(match, 'Expected 6-digit OTP in email body')
        return match.group(1)

    def test_chandigarh_university_seeded_and_universities_endpoint_filters_active(self):
        inactive_uni = University.objects.create(
            name='Inactive Tech',
            slug='inactive-tech',
            city='Delhi',
            state='Delhi',
            is_active=False,
        )
        UniversityEmailDomain.objects.create(
            university=inactive_uni,
            domain='inactivetech.edu',
            is_active=True,
        )
        UniversityEmailDomain.objects.create(
            university=self.cu,
            domain='old.cuchd.in',
            is_active=False,
        )

        res = self.client.get('/api/accounts/universities/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        data = res.json()
        slugs = [u['slug'] for u in data]
        self.assertIn('chandigarh-university', slugs)
        self.assertNotIn('inactive-tech', slugs)
        cu_entry = next(u for u in data if u['slug'] == 'chandigarh-university')
        self.assertEqual(cu_entry['allowed_domains'], ['cuchd.in'])

    def test_no_auto_verification_on_signup_login_or_google_with_cuchd_email(self):
        signup_res = self.client.post('/api/accounts/signup/', {
            'username': 'cuchd_signup',
            'email': '22bcs9999@cuchd.in',
            'mobile_number': '9876503333',
            'password': 'StrongPassword123!',
            'confirm_password': 'StrongPassword123!',
            'accept_terms': True,
            'acknowledge_privacy': True,
            'terms_version': '1.0',
            'privacy_policy_version': '1.0',
        }, format='json')
        self.assertEqual(signup_res.status_code, status.HTTP_201_CREATED)
        self.assertFalse(signup_res.json()['user']['is_student_verified'])
        self.assertIsNone(signup_res.json()['user']['university_email'])

        login_res = self.client.post('/api/accounts/login/', {
            'identifier': '22bcs9999@cuchd.in',
            'password': 'StrongPassword123!',
        }, format='json')
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        self.assertFalse(login_res.json()['user']['is_student_verified'])

        with patch('accounts.views.verify_firebase_token') as mock_verify:
            mock_verify.return_value = {
                'uid': 'firebase-uid-cuchd-1',
                'email': '22bcs8888@cuchd.in',
                'name': 'CU Student',
                'email_verified': True,
                'firebase': {'sign_in_provider': 'google.com'},
            }
            google_res = self.client.post('/api/accounts/google/', {
                'id_token': 'fake-firebase-token',
                'accept_terms': True,
                'acknowledge_privacy': True,
                'terms_version': '1.0',
                'privacy_policy_version': '1.0',
            }, format='json')
            self.assertEqual(google_res.status_code, status.HTTP_200_OK)
            self.assertFalse(google_res.json()['user']['is_student_verified'])

    def test_domain_and_email_validation_rejects_disallowed_or_malformed(self):
        self.client.force_authenticate(user=self.user)
        for bad_email in [
            'student@gmail.com',
            'student@fake-cuchd.in',
            'not-an-email',
            'student@subdomain.cuchd.in',
            '',
        ]:
            res = self.client.post('/api/accounts/student/send-otp/', {
                'university_id': self.cu.id,
                'university_email': bad_email,
            }, format='json')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(len(mail.outbox), 0)

    def test_full_otp_send_verify_lifecycle_and_me_status_endpoints(self):
        self.client.force_authenticate(user=self.user)

        send_res = self.client.post('/api/accounts/student/send-otp/', {
            'university_id': self.cu.id,
            'university_email': '  22BCS1001@CUCHD.IN  ',
        }, format='json')
        self.assertEqual(send_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)

        sent_mail = mail.outbox[0]
        self.assertEqual(sent_mail.subject, 'CUmarketplace — Verify Your University Email')
        self.assertEqual(sent_mail.to, ['22bcs1001@cuchd.in'])
        self.assertEqual(len(sent_mail.alternatives), 1)
        html_body = sent_mail.alternatives[0][0]
        self.assertIn('#0B0F0D', html_body)
        self.assertIn('#D9C7A3', html_body)

        otp = self._extract_otp_from_outbox()
        challenge = StudentVerificationChallenge.objects.get(user=self.user)
        self.assertEqual(challenge.email, '22bcs1001@cuchd.in')
        self.assertEqual(challenge.delivery_status, StudentVerificationChallenge.DeliveryStatus.SENT)
        # Raw OTP is hashed and never stored in plaintext
        self.assertNotEqual(challenge.otp_hash, otp)
        self.assertNotIn(otp, challenge.otp_hash)

        # Status shows active challenge metadata without exposing OTP or hash
        status_res = self.client.get('/api/accounts/student/status/')
        self.assertEqual(status_res.status_code, status.HTTP_200_OK)
        status_data = status_res.json()
        self.assertFalse(status_data['is_student_verified'])
        self.assertIsNotNone(status_data['active_challenge'])
        self.assertEqual(status_data['active_challenge']['university_email'], '22bcs1001@cuchd.in')
        self.assertNotIn('otp_hash', status_data['active_challenge'])

        verify_res = self.client.post('/api/accounts/student/verify-otp/', {
            'university_email': '22bcs1001@cuchd.in',
            'otp': otp,
        }, format='json')
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        verified_user_data = verify_res.json()['user']
        self.assertTrue(verified_user_data['is_student_verified'])
        self.assertEqual(verified_user_data['university']['slug'], 'chandigarh-university')
        self.assertEqual(verified_user_data['university_email'], '22bcs1001@cuchd.in')
        self.assertIsNotNone(verified_user_data['student_verified_at'])

        # Single-use: reusing the same OTP fails
        replay_res = self.client.post('/api/accounts/student/verify-otp/', {
            'university_email': '22bcs1001@cuchd.in',
            'otp': otp,
        }, format='json')
        self.assertEqual(replay_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(replay_res.json()['code'], 'already_verified')

        # Me endpoint exposes verified state
        me_res = self.client.get('/api/accounts/me/')
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        self.assertTrue(me_res.json()['is_student_verified'])

    def test_wrong_otp_persists_attempts_and_locks_after_five_failures(self):
        self.client.force_authenticate(user=self.user)
        send_res = self.client.post('/api/accounts/student/send-otp/', {
            'university_id': self.cu.id,
            'university_email': '22bcs1002@cuchd.in',
        }, format='json')
        self.assertEqual(send_res.status_code, status.HTTP_200_OK)

        real_otp = self._extract_otp_from_outbox()
        wrong_otp = '000000' if real_otp != '000000' else '999999'

        for i in range(4):
            res = self.client.post('/api/accounts/student/verify-otp/', {
                'university_email': '22bcs1002@cuchd.in',
                'otp': wrong_otp,
            }, format='json')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertEqual(res.json()['code'], 'invalid_otp')
            challenge = StudentVerificationChallenge.objects.get(user=self.user)
            self.assertEqual(challenge.attempts, i + 1)

        # 5th failure locks the challenge permanently
        res_5 = self.client.post('/api/accounts/student/verify-otp/', {
            'university_email': '22bcs1002@cuchd.in',
            'otp': wrong_otp,
        }, format='json')
        self.assertEqual(res_5.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res_5.json()['code'], 'max_attempts_exceeded')

        # Even real OTP is now rejected once max attempts exceeded
        res_real = self.client.post('/api/accounts/student/verify-otp/', {
            'university_email': '22bcs1002@cuchd.in',
            'otp': real_otp,
        }, format='json')
        self.assertEqual(res_real.status_code, status.HTTP_400_BAD_REQUEST)

    def test_expired_otp_and_resend_invalidation_and_cross_user_isolation(self):
        self.client.force_authenticate(user=self.user)
        self.client.post('/api/accounts/student/send-otp/', {
            'university_id': self.cu.id,
            'university_email': '22bcs1003@cuchd.in',
        }, format='json')
        first_otp = self._extract_otp_from_outbox(0)
        first_challenge = StudentVerificationChallenge.objects.get(user=self.user)

        # Cross-user isolation: another user cannot consume this OTP
        self.client.force_authenticate(user=self.other_user)
        cross_res = self.client.post('/api/accounts/student/verify-otp/', {
            'university_email': '22bcs1003@cuchd.in',
            'otp': first_otp,
        }, format='json')
        self.assertEqual(cross_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Move first challenge back beyond cooldown so resend succeeds and invalidates first OTP
        StudentVerificationChallenge.objects.filter(pk=first_challenge.pk).update(
            created_at=timezone.now() - timedelta(seconds=120)
        )
        self.client.force_authenticate(user=self.user)
        resend_res = self.client.post('/api/accounts/student/send-otp/', {
            'university_id': self.cu.id,
            'university_email': '22bcs1003@cuchd.in',
        }, format='json')
        self.assertEqual(resend_res.status_code, status.HTTP_200_OK)
        first_challenge.refresh_from_db()
        self.assertIsNotNone(first_challenge.invalidated_at)

        second_otp = self._extract_otp_from_outbox(-1)
        if first_otp != second_otp:
            old_res = self.client.post('/api/accounts/student/verify-otp/', {
                'university_email': '22bcs1003@cuchd.in',
                'otp': first_otp,
            }, format='json')
            self.assertEqual(old_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Expire the active challenge
        active = StudentVerificationChallenge.objects.filter(
            user=self.user,
            invalidated_at__isnull=True,
        ).first()
        StudentVerificationChallenge.objects.filter(pk=active.pk).update(
            expires_at=timezone.now() - timedelta(seconds=5)
        )
        exp_res = self.client.post('/api/accounts/student/verify-otp/', {
            'university_email': '22bcs1003@cuchd.in',
            'otp': second_otp,
        }, format='json')
        self.assertEqual(exp_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(exp_res.json()['code'], 'otp_expired')

    def test_rate_limits_cooldown_and_daily_caps(self):
        self.client.force_authenticate(user=self.user)
        res1 = self.client.post('/api/accounts/student/send-otp/', {
            'university_id': self.cu.id,
            'university_email': '22bcs1004@cuchd.in',
        }, format='json')
        self.assertEqual(res1.status_code, status.HTTP_200_OK)

        # Immediate resend hits 60s cooldown
        res_cool = self.client.post('/api/accounts/student/send-otp/', {
            'university_id': self.cu.id,
            'university_email': '22bcs1004@cuchd.in',
        }, format='json')
        self.assertEqual(res_cool.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertEqual(res_cool.json()['code'], 'resend_cooldown')
        self.assertIn('Retry-After', res_cool)

        # Exceed user daily limit (5)
        with override_settings(STUDENT_OTP_RESEND_COOLDOWN_SECONDS=0, STUDENT_OTP_MAX_PER_USER_24H=2):
            res2 = self.client.post('/api/accounts/student/send-otp/', {
                'university_id': self.cu.id,
                'university_email': '22bcs1004@cuchd.in',
            }, format='json')
            self.assertEqual(res2.status_code, status.HTTP_200_OK)
            res3 = self.client.post('/api/accounts/student/send-otp/', {
                'university_id': self.cu.id,
                'university_email': '22bcs1004@cuchd.in',
            }, format='json')
            self.assertEqual(res3.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
            self.assertEqual(res3.json()['code'], 'user_daily_limit_exceeded')

        # Verify throttling after exceeding threshold
        with override_settings(STUDENT_OTP_VERIFY_MAX_PER_USER_WINDOW=2):
            for _ in range(2):
                self.client.post('/api/accounts/student/verify-otp/', {
                    'university_email': '22bcs1004@cuchd.in',
                    'otp': '123456',
                }, format='json')
            throttled = self.client.post('/api/accounts/student/verify-otp/', {
                'university_email': '22bcs1004@cuchd.in',
                'otp': '123456',
            }, format='json')
            self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
            self.assertEqual(throttled.json()['code'], 'verify_rate_limit_user')

    def test_unique_university_email_and_read_only_me_protection(self):
        # Verify user with unique university email
        self.user.university = self.cu
        self.user.university_email = '22bcs1005@cuchd.in'
        self.user.is_student_verified = True
        self.user.student_verified_at = timezone.now()
        self.user.save()

        # Other user cannot request OTP for already-claimed email
        self.client.force_authenticate(user=self.other_user)
        res_dup = self.client.post('/api/accounts/student/send-otp/', {
            'university_id': self.cu.id,
            'university_email': '22BCS1005@CUCHD.IN',
        }, format='json')
        self.assertEqual(res_dup.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res_dup.json()['code'], 'university_email_unavailable')

        # Unverified user cannot spoof verification fields or email via PATCH /me/
        res_patch = self.client.patch('/api/accounts/me/', {
            'email': 'spoofed@cuchd.in',
            'is_student_verified': True,
            'university': self.cu.id,
            'university_email': 'spoofed@cuchd.in',
            'mobile_number': '9876509999',
        }, format='json')
        self.assertEqual(res_patch.status_code, status.HTTP_200_OK)
        self.other_user.refresh_from_db()
        self.assertFalse(self.other_user.is_student_verified)
        self.assertIsNone(self.other_user.university_email)
        self.assertEqual(self.other_user.email, 'other.user@gmail.com')
        self.assertEqual(self.other_user.mobile_number, '9876509999')

    def test_admin_revocation_and_challenge_security(self):
        self.user.university = self.cu
        self.user.university_email = '22bcs1006@cuchd.in'
        self.user.is_student_verified = True
        self.user.student_verified_at = timezone.now()
        self.user.save()

        challenge_admin = StudentVerificationChallengeAdmin(StudentVerificationChallenge, AdminSite())
        self.assertFalse(challenge_admin.has_add_permission(None))
        self.assertFalse(challenge_admin.has_change_permission(None))
        self.assertIn('otp_hash', challenge_admin.exclude)

        revoke_student_verification(self.user)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_student_verified)
        self.assertIsNone(self.user.university)
        self.assertIsNone(self.user.university_email)
        self.assertIsNone(self.user.student_verified_at)

        # Ensure DB check constraint enforces university + email + timestamp when verified
        self.user.is_student_verified = True
        with self.assertRaises(Exception):
            self.user.save()


class PublicSellerProfileTests(TestCase):
    def setUp(self):
        from decimal import Decimal
        from django.contrib.auth import get_user_model
        from django.utils import timezone
        from rest_framework.test import APIClient
        from accounts.models import University
        from listings.models import Listing

        self.Decimal = Decimal
        self.Listing = Listing
        self.User = get_user_model()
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
        self.inactive_uni, _ = University.objects.get_or_create(
            slug='inactive-test-uni',
            defaults={
                'name': 'Archived Campus Institute',
                'city': 'Mohali',
                'state': 'Punjab',
                'is_active': False,
            },
        )

        self.seller = self.User.objects.create_user(
            email='seller.private@gmail.com',
            username='verified_campus_seller',
            password='StrongPassword123!',
            mobile_number='9899900001',
            firebase_uid='firebase-uid-secret-123',
        )
        self.seller.university = self.university
        self.seller.university_email = 'verified.seller@cuchd.in'
        self.seller.is_student_verified = True
        self.seller.student_verified_at = timezone.now()
        self.seller.last_login = timezone.now()
        self.seller.save()

        self.unverified_viewer = self.User.objects.create_user(
            email='viewer.only@gmail.com',
            username='viewer_only_user',
            password='StrongPassword123!',
            mobile_number='9899900002',
        )

        self.suspended_seller = self.User.objects.create_user(
            email='suspended.seller@gmail.com',
            username='suspended_campus_seller',
            password='StrongPassword123!',
            mobile_number='9899900003',
            is_active=False,
        )
        self.Listing.objects.create(
            seller=self.suspended_seller,
            title='Suspended Listing',
            description='Must remain hidden',
            category='Miscellaneous',
            listing_type=self.Listing.ListingType.SELL,
            price=self.Decimal('300.00'),
        )

    def test_public_profile_eligibility_guest_access_and_privacy_allowlist(self):
        # Verified seller with 0 active listings still has an accessible public profile
        res_guest = self.client.get(f'/api/accounts/sellers/{self.seller.id}/')
        self.assertEqual(res_guest.status_code, 200)
        data = res_guest.json()
        self.assertEqual(
            set(data.keys()),
            {'id', 'username', 'is_student_verified', 'university', 'member_since', 'listing_stats'},
        )
        self.assertEqual(data['id'], self.seller.id)
        self.assertEqual(data['username'], 'verified_campus_seller')
        self.assertTrue(data['is_student_verified'])
        self.assertEqual(data['university'], {'name': 'Chandigarh University'})
        self.assertRegex(data['member_since'], r'^\d{4}-\d{2}$')
        self.assertEqual(data['listing_stats'], {'active': 0, 'for_sale': 0, 'for_rent': 0, 'sold': 0})

        # Never leaks private account fields or PII
        raw = str(data)
        self.assertNotIn('seller.private@gmail.com', raw)
        self.assertNotIn('verified.seller@cuchd.in', raw)
        self.assertNotIn('9899900001', raw)
        self.assertNotIn('firebase-uid-secret-123', raw)
        for forbidden_key in (
            'email',
            'university_email',
            'mobile_number',
            'firebase_uid',
            'password',
            'student_verified_at',
            'last_login',
            'date_joined',
            'is_staff',
            'is_superuser',
            'is_active',
        ):
            self.assertNotIn(forbidden_key, data)

        # Authenticated unverified and verified users also access eligible public profile
        self.client.force_authenticate(user=self.unverified_viewer)
        self.assertEqual(self.client.get(f'/api/accounts/sellers/{self.seller.id}/').status_code, 200)
        self.client.force_authenticate(user=self.seller)
        self.assertEqual(self.client.get(f'/api/accounts/sellers/{self.seller.id}/').status_code, 200)
        self.client.force_authenticate(user=None)

        # Nonexistent, overflow, suspended, and arbitrary non-seller users return uniform 404
        nonexistent_res = self.client.get('/api/accounts/sellers/999999/')
        suspended_res = self.client.get(f'/api/accounts/sellers/{self.suspended_seller.id}/')
        arbitrary_user_res = self.client.get(f'/api/accounts/sellers/{self.unverified_viewer.id}/')
        self.assertEqual(nonexistent_res.status_code, 404)
        self.assertEqual(suspended_res.status_code, 404)
        self.assertEqual(arbitrary_user_res.status_code, 404)
        self.assertEqual(nonexistent_res.json(), suspended_res.json())
        self.assertEqual(self.client.get('/api/accounts/sellers/0/').status_code, 404)
        self.assertEqual(self.client.get('/api/accounts/sellers/99999999999999999999999/').status_code, 404)

    def test_verification_revocation_inactive_university_stats_and_query_count(self):
        from accounts.verification_service import revoke_student_verification

        s1 = self.Listing.objects.create(
            seller=self.seller,
            title='Active Book',
            description='Stats test',
            category='Books & Study Materials',
            listing_type=self.Listing.ListingType.SELL,
            price=self.Decimal('200.00'),
            status=self.Listing.Status.ACTIVE,
        )
        r1 = self.Listing.objects.create(
            seller=self.seller,
            title='Active Cycle',
            description='Stats test',
            category='Cycles & Mobility',
            listing_type=self.Listing.ListingType.RENT,
            rental_price=self.Decimal('50.00'),
            security_deposit=self.Decimal('500.00'),
            status=self.Listing.Status.ACTIVE,
        )
        self.Listing.objects.create(
            seller=self.seller,
            title='Sold Lamp',
            description='Excluded',
            category='Room Decor',
            listing_type=self.Listing.ListingType.SELL,
            price=self.Decimal('150.00'),
            status=self.Listing.Status.SOLD,
        )
        self.Listing.objects.create(
            seller=self.seller,
            title='Rented Kettle',
            description='Excluded',
            category='Kitchen & Appliances',
            listing_type=self.Listing.ListingType.RENT,
            rental_price=self.Decimal('40.00'),
            security_deposit=self.Decimal('200.00'),
            status=self.Listing.Status.RENTED,
        )
        self.Listing.objects.create(
            seller=self.seller,
            title='Inactive Coat',
            description='Excluded',
            category='Fashion & Hostel Wear',
            listing_type=self.Listing.ListingType.SELL,
            price=self.Decimal('400.00'),
            status=self.Listing.Status.INACTIVE,
        )

        # Bounded query count = 2 (User+University SELECT + COUNT aggregation) even with multiple listings
        with self.assertNumQueries(2):
            res = self.client.get(f'/api/accounts/sellers/{self.seller.id}/')
        self.assertEqual(res.status_code, 200)
        stats = res.json()['listing_stats']
        self.assertEqual(stats, {'active': 2, 'for_sale': 1, 'for_rent': 1, 'sold': 1})
        self.assertEqual(stats['active'], stats['for_sale'] + stats['for_rent'])

        # Status transition and deletion update counts live
        s1.status = self.Listing.Status.SOLD
        s1.save(update_fields=['status'])
        self.assertEqual(
            self.client.get(f'/api/accounts/sellers/{self.seller.id}/').json()['listing_stats'],
            {'active': 1, 'for_sale': 0, 'for_rent': 1, 'sold': 2},
        )
        s1.status = self.Listing.Status.ACTIVE
        s1.save(update_fields=['status'])
        r1.delete()
        self.assertEqual(
            self.client.get(f'/api/accounts/sellers/{self.seller.id}/').json()['listing_stats'],
            {'active': 1, 'for_sale': 1, 'for_rent': 0, 'sold': 1},
        )

        # Inactive university clears public verification badge & university consistently across Profile + Marketplace
        self.seller.university = self.inactive_uni
        self.seller.save(update_fields=['university'])
        inactive_uni_profile = self.client.get(f'/api/accounts/sellers/{self.seller.id}/').json()
        self.assertFalse(inactive_uni_profile['is_student_verified'])
        self.assertIsNone(inactive_uni_profile['university'])
        listing_item = self.client.get(f'/api/listings/?seller_id={self.seller.id}').json()['results'][0]
        self.assertFalse(listing_item['seller_verified'])
        self.assertIsNone(listing_item['seller_university'])

        # Revoked verification while keeping an active listing still shows profile without verified badge
        self.seller.university = self.university
        self.seller.save(update_fields=['university'])
        revoke_student_verification(self.seller)
        revoked_profile = self.client.get(f'/api/accounts/sellers/{self.seller.id}/').json()
        self.assertFalse(revoked_profile['is_student_verified'])
        self.assertIsNone(revoked_profile['university'])


class PasswordRecoveryTests(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model
        from django.utils import timezone
        from rest_framework.test import APIClient
        from accounts.models import University, UniversityEmailDomain

        self.User = get_user_model()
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
        UniversityEmailDomain.objects.get_or_create(
            university=self.cu,
            domain='cuchd.in',
            defaults={'is_active': True},
        )

        self.user_verified = self.User.objects.create_user(
            email='recover.verified@gmail.com',
            username='recover_verified',
            password='OldPassword123!',
            mobile_number='9844400001',
            firebase_uid='recover-dual-google-uid',
        )
        self.user_verified.university = self.cu
        self.user_verified.university_email = 'recover.uni@cuchd.in'
        self.user_verified.is_student_verified = True
        self.user_verified.student_verified_at = timezone.now()
        self.user_verified.save()

        self.user_unverified = self.User.objects.create_user(
            email='recover.unverified@gmail.com',
            username='recover_unverified',
            password='OldPassword123!',
            mobile_number='9844400002',
        )
        from accounts.agreement_service import record_user_agreements
        record_user_agreements(self.user_unverified)

        self.user_google_only = self.User.objects.create_user(
            email='google.only@gmail.com',
            username='google_only_user',
            mobile_number=None,
        )
        self.user_google_only.firebase_uid = 'google-only-uid-99'
        self.user_google_only.set_unusable_password()
        self.user_google_only.save()

        self.user_inactive = self.User.objects.create_user(
            email='suspended.recover@gmail.com',
            username='suspended_recover',
            password='OldPassword123!',
            mobile_number='9844400003',
            is_active=False,
        )

        self.user_staff = self.User.objects.create_user(
            email='staff.admin@gmail.com',
            username='staff_recover',
            password='OldPassword123!',
            mobile_number='9844400004',
            is_staff=True,
        )

    @staticmethod
    def _extract_uid_and_token_from_email(email_body):
        import re
        match = re.search(r'/reset-password#uid=([^&\s]+)&token=([^\s"<]+)', email_body)
        return (match.group(1), match.group(2)) if match else (None, None)

    @override_settings(
        FRONTEND_URL='http://localhost:5173',
        DEBUG=True,
        ALLOWED_HOSTS=['testserver', 'localhost', '127.0.0.1', 'evil-attacker.com'],
    )
    def test_request_enumeration_protection_eligibility_origin_and_google_hardening(self):
        from accounts.models import PasswordResetRequestLog

        mail.outbox.clear()

        # 1. Eligible verified user with Host header spoofing attempt -> uses FRONTEND_URL, not evil.com
        res = self.client.post(
            '/api/accounts/password-reset/request/',
            {'email': '  ReCoVeR.VeRiFiEd@Gmail.com '},
            format='json',
            HTTP_HOST='evil-attacker.com',
        )
        self.assertEqual(res.status_code, 200)
        self.assertIn('no-store', res['Cache-Control'])
        self.assertEqual(len(mail.outbox), 1)
        sent = mail.outbox[0]
        self.assertEqual(sent.to, ['recover.verified@gmail.com'])
        self.assertEqual(sent.subject, 'Reset your CUmarketplace password')
        self.assertIn('http://localhost:5173/reset-password#uid=', sent.body)
        self.assertNotIn('evil-attacker.com', sent.body)
        self.assertNotIn('OldPassword123!', sent.body)
        self.assertNotIn('token', res.json())
        # Attempt log stores HMAC digest, never plaintext email
        log_entry = PasswordResetRequestLog.objects.first()
        self.assertNotEqual(log_entry.email_hmac, 'recover.verified@gmail.com')
        self.assertEqual(len(log_entry.email_hmac), 64)

        # 2. Eligible unverified student ALSO receives reset email
        mail.outbox.clear()
        res_unver = self.client.post(
            '/api/accounts/password-reset/request/',
            {'email': 'recover.unverified@gmail.com'},
            format='json',
            REMOTE_ADDR='10.0.0.2',
        )
        self.assertEqual(res_unver.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)

        # 3. Nonexistent, Google-only, inactive, and staff accounts return IDENTICAL 200 response with ZERO emails
        mail.outbox.clear()
        for idx, addr in enumerate([
            'nobody@gmail.com',
            'google.only@gmail.com',
            'suspended.recover@gmail.com',
            'staff.admin@gmail.com',
        ]):
            r = self.client.post(
                '/api/accounts/password-reset/request/',
                {'email': addr},
                format='json',
                REMOTE_ADDR=f'10.0.1.{idx + 10}',
            )
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json(), res.json())
        self.assertEqual(len(mail.outbox), 0)

        # 4. Malformed email and oversized body return 400
        self.assertEqual(
            self.client.post('/api/accounts/password-reset/request/', {'email': 'not-an-email'}, format='json').status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                '/api/accounts/password-reset/request/',
                {'email': 'a@b.com', 'junk': 'x' * 9000},
                format='json',
            ).status_code,
            400,
        )

        # 5. GoogleLoginView security checks: unverified email cannot link existing account; inactive cannot login
        with patch('accounts.views.verify_firebase_token') as mock_vf:
            mock_vf.return_value = {
                'uid': 'attacker-uid-123',
                'email': 'recover.unverified@gmail.com',
                'email_verified': False,
                'firebase': {'sign_in_provider': 'google.com'},
            }
            bad_google = self.client.post('/api/accounts/google/', {'id_token': 'tok'}, format='json')
            self.assertEqual(bad_google.status_code, 401)
            self.user_unverified.refresh_from_db()
            self.assertIsNone(self.user_unverified.firebase_uid)

            mock_vf.return_value = {
                'uid': 'suspended-google-uid',
                'email': 'suspended.recover@gmail.com',
                'email_verified': True,
                'firebase': {'sign_in_provider': 'google.com'},
            }
            inactive_google = self.client.post('/api/accounts/google/', {'id_token': 'tok2'}, format='json')
            self.assertEqual(inactive_google.status_code, 401)

    @override_settings(
        FRONTEND_URL='https://app.cumarketplace.in',
        DEBUG=False,
        PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS=60,
        PASSWORD_RESET_MAX_EMAILS_PER_HOUR=2,
        PASSWORD_RESET_MAX_EMAILS_PER_DAY=3,
        PASSWORD_RESET_MAX_IP_PER_HOUR=5,
        SHARED_SMTP_DAILY_BUDGET=4,
        STUDENT_OTP_MAX_GLOBAL_24H=2,
    )
    def test_rate_limits_shared_smtp_budget_and_smtp_failure_safety(self):
        from django.utils import timezone
        from datetime import timedelta
        from accounts.models import PasswordResetRequestLog

        # Same address hits 60s cooldown identically for existent & nonexistent addresses
        r1 = self.client.post(
            '/api/accounts/password-reset/request/',
            {'email': 'nobody.limit@gmail.com'},
            format='json',
            REMOTE_ADDR='10.1.0.1',
        )
        self.assertEqual(r1.status_code, 200)
        r2 = self.client.post(
            '/api/accounts/password-reset/request/',
            {'email': 'nobody.limit@gmail.com'},
            format='json',
            REMOTE_ADDR='10.1.0.1',
        )
        self.assertEqual(r2.status_code, 429)

        # Shared SMTP budget reserves 2 slots for OTP (`SHARED_SMTP_DAILY_BUDGET=4 - STUDENT_OTP_MAX_GLOBAL_24H=2 = 2` recovery emails max)
        mail.outbox.clear()
        for idx, em in enumerate(['recover.verified@gmail.com', 'recover.unverified@gmail.com']):
            res = self.client.post(
                '/api/accounts/password-reset/request/',
                {'email': em},
                format='json',
                REMOTE_ADDR=f'10.2.0.{idx + 1}',
            )
            self.assertEqual(res.status_code, 200)
        self.assertEqual(len(mail.outbox), 2)

        # 3rd recovery email cannot consume OTP's 2 reserved daily slots -> not sent, while OTP STILL succeeds!
        mail.outbox.clear()
        extra_user = self.User.objects.create_user(
            email='recover.third@gmail.com',
            username='recover_third',
            password='OldPassword123!',
            mobile_number='9844400099',
        )
        from accounts.agreement_service import record_user_agreements
        record_user_agreements(extra_user)
        res_capped = self.client.post(
            '/api/accounts/password-reset/request/',
            {'email': extra_user.email},
            format='json',
            REMOTE_ADDR='10.2.0.3',
        )
        self.assertEqual(res_capped.status_code, 200)
        self.assertEqual(len(mail.outbox), 0)

        self.client.force_authenticate(user=extra_user)
        otp_res = self.client.post(
            '/api/accounts/student/send-otp/',
            {'university_id': self.cu.id, 'university_email': 'reserved.otp@cuchd.in'},
            format='json',
        )
        self.assertEqual(otp_res.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.client.force_authenticate(user=None)

        # SMTP error during dispatch does not leak internal error or credentials
        PasswordResetRequestLog.objects.all().update(created_at=timezone.now() - timedelta(days=2))
        with patch('accounts.email_service.EmailMultiAlternatives.send', side_effect=smtplib.SMTPAuthenticationError(535, b'secret-cred-fail')):
            res_smtp_err = self.client.post(
                '/api/accounts/password-reset/request/',
                {'email': 'recover.verified@gmail.com'},
                format='json',
                REMOTE_ADDR='10.2.0.4',
            )
        self.assertEqual(res_smtp_err.status_code, 200)
        self.assertNotIn('535', str(res_smtp_err.json()))
        self.assertNotIn('secret-cred-fail', str(res_smtp_err.json()))

    @override_settings(FRONTEND_URL='http://localhost:5173', DEBUG=True, PASSWORD_RESET_TIMEOUT=900)
    def test_validate_confirm_single_use_session_revocation_and_log_cleanup(self):
        from django.contrib.auth.tokens import default_token_generator
        from django.utils import timezone
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode
        from datetime import timedelta
        from accounts.models import PasswordResetRequestLog
        from accounts.views import get_tokens_for_user
        import io

        # Obtain active JWT access + refresh cookie BEFORE reset for verified user & unrelated user_unverified
        login_res = self.client.post(
            '/api/accounts/login/',
            {'identifier': 'recover.verified@gmail.com', 'password': 'OldPassword123!'},
            format='json',
        )
        self.assertEqual(login_res.status_code, 200)
        old_access = login_res.json()['access']
        old_refresh_cookie = login_res.cookies['refresh_token'].value

        other_tokens = get_tokens_for_user(self.user_unverified)

        # Request reset email and extract uid & token
        mail.outbox.clear()
        req_res = self.client.post(
            '/api/accounts/password-reset/request/',
            {'email': 'recover.verified@gmail.com'},
            format='json',
            REMOTE_ADDR='10.3.0.1',
        )
        self.assertEqual(req_res.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        uid, token = self._extract_uid_and_token_from_email(mail.outbox[0].body)
        self.assertTrue(uid and token)

        # Validating link works repeatedly without consuming token or changing password
        val1 = self.client.post('/api/accounts/password-reset/validate/', {'uid': uid, 'token': token}, format='json')
        val2 = self.client.post('/api/accounts/password-reset/validate/', {'uid': uid, 'token': token}, format='json')
        self.assertEqual(val1.status_code, 200)
        self.assertEqual(val2.status_code, 200)

        # Invalid/cross-user/malformed/expired tokens rejected without account details
        other_uid = urlsafe_base64_encode(force_bytes(self.user_unverified.pk))
        self.assertEqual(
            self.client.post('/api/accounts/password-reset/validate/', {'uid': other_uid, 'token': token}, format='json').status_code,
            400,
        )
        self.assertEqual(
            self.client.post('/api/accounts/password-reset/validate/', {'uid': 'bad-uid!', 'token': token}, format='json').status_code,
            400,
        )
        with override_settings(PASSWORD_RESET_TIMEOUT=-1):
            exp_res = self.client.post('/api/accounts/password-reset/validate/', {'uid': uid, 'token': token}, format='json')
            self.assertEqual(exp_res.status_code, 400)

        # Weak, mismatched, and reused-current password rejected; failed attempts don't invalidate token
        self.assertEqual(
            self.client.post('/api/accounts/password-reset/confirm/', {
                'uid': uid,
                'token': token,
                'new_password': 'StrongNewPassword99!',
                'confirm_password': 'DifferentPassword99!',
            }, format='json').status_code,
            400,
        )
        self.assertEqual(
            self.client.post('/api/accounts/password-reset/confirm/', {
                'uid': uid,
                'token': token,
                'new_password': 'password',
                'confirm_password': 'password',
            }, format='json').status_code,
            400,
        )
        self.assertEqual(
            self.client.post('/api/accounts/password-reset/confirm/', {
                'uid': uid,
                'token': token,
                'new_password': 'OldPassword123!',
                'confirm_password': 'OldPassword123!',
            }, format='json').status_code,
            400,
        )

        # Valid confirmation updates password, increments auth_version, preserves profile/verification/Google UID
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            conf_res = self.client.post('/api/accounts/password-reset/confirm/', {
                'uid': uid,
                'token': token,
                'new_password': 'NewStrongPassword#2026',
                'confirm_password': 'NewStrongPassword#2026',
            }, format='json')
        self.assertEqual(conf_res.status_code, 200)
        self.assertNotIn('access', conf_res.json())

        # Confirmation email sent without password/token leaks
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].subject, 'Your CUmarketplace password has been changed')
        self.assertNotIn('NewStrongPassword#2026', mail.outbox[0].body)
        self.assertNotIn(token, mail.outbox[0].body)

        self.user_verified.refresh_from_db()
        self.assertEqual(self.user_verified.auth_version, 2)
        self.assertTrue(self.user_verified.is_student_verified)
        self.assertEqual(self.user_verified.university_id, self.cu.id)
        self.assertEqual(self.user_verified.mobile_number, '9844400001')
        self.assertEqual(self.user_verified.firebase_uid, 'recover-dual-google-uid')

        # Used token cannot be reused
        self.assertEqual(
            self.client.post('/api/accounts/password-reset/validate/', {'uid': uid, 'token': token}, format='json').status_code,
            400,
        )
        self.assertEqual(
            self.client.post('/api/accounts/password-reset/confirm/', {
                'uid': uid,
                'token': token,
                'new_password': 'AnotherPassword#2026',
                'confirm_password': 'AnotherPassword#2026',
            }, format='json').status_code,
            400,
        )

        # Old password rejected, new password succeeds, dual Google login STILL works
        self.assertEqual(
            self.client.post('/api/accounts/login/', {
                'identifier': 'recover.verified@gmail.com',
                'password': 'OldPassword123!',
            }, format='json').status_code,
            401,
        )
        new_login = self.client.post('/api/accounts/login/', {
            'identifier': 'recover.verified@gmail.com',
            'password': 'NewStrongPassword#2026',
        }, format='json')
        self.assertEqual(new_login.status_code, 200)

        # Previously issued access token and refresh cookie are REJECTED
        self.assertEqual(
            self.client.get('/api/accounts/me/', HTTP_AUTHORIZATION=f'Bearer {old_access}').status_code,
            401,
        )
        self.assertEqual(
            self.client.get('/api/notifications/', HTTP_AUTHORIZATION=f'Bearer {old_access}').status_code,
            401,
        )
        self.client.cookies['refresh_token'] = old_refresh_cookie
        refresh_denied = self.client.post('/api/accounts/token/refresh/')
        self.assertEqual(refresh_denied.status_code, 401)
        self.client.cookies.clear()

        # Other user's session remains completely intact
        self.assertEqual(
            self.client.get('/api/accounts/me/', HTTP_AUTHORIZATION=f"Bearer {other_tokens['access']}").status_code,
            200,
        )

        # Log cleanup dry-run and real deletion
        old_log = PasswordResetRequestLog.objects.first()
        PasswordResetRequestLog.objects.filter(pk=old_log.pk).update(created_at=timezone.now() - timedelta(days=45))
        from django.core.management import call_command
        dry_out = io.StringIO()
        call_command('cleanup_password_reset_logs', '--days', '30', '--dry-run', stdout=dry_out)
        self.assertIn('1 log entry', dry_out.getvalue())
        self.assertTrue(PasswordResetRequestLog.objects.filter(pk=old_log.pk).exists())
        call_command('cleanup_password_reset_logs', '--days', '30', stdout=io.StringIO())
        self.assertFalse(PasswordResetRequestLog.objects.filter(pk=old_log.pk).exists())

        # Confirmation email failure does not reverse password change
        token2 = default_token_generator.make_token(self.user_verified)
        with patch('accounts.password_reset_service.send_email', side_effect=RuntimeError('SMTP down')):
            with self.captureOnCommitCallbacks(execute=True):
                res_ok = self.client.post('/api/accounts/password-reset/confirm/', {
                    'uid': uid,
                    'token': token2,
                    'new_password': 'ThirdStrongPassword#2026',
                    'confirm_password': 'ThirdStrongPassword#2026',
                }, format='json')
        self.assertEqual(res_ok.status_code, 200)
        self.user_verified.refresh_from_db()
        self.assertTrue(self.user_verified.check_password('ThirdStrongPassword#2026'))


class PasswordRecoverySessionInvalidationTests(TransactionTestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model
        from django.utils import timezone
        from accounts.models import University
        from listings.models import Listing
        from chat.models import Conversation

        self.User = get_user_model()
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={'name': 'Chandigarh University', 'city': 'Mohali', 'state': 'Punjab', 'is_active': True},
        )
        self.user = self.User.objects.create_user(
            email='pwconc1@gmail.com',
            username='pw_conc_1',
            password='OldPassword123!',
            mobile_number='9855500001',
        )
        self.user.university = self.cu
        self.user.university_email = 'pwconc1@cuchd.in'
        self.user.is_student_verified = True
        self.user.student_verified_at = timezone.now()
        self.user.save()

        self.peer = self.User.objects.create_user(
            email='pwconc2@gmail.com',
            username='pw_conc_2',
            password='OldPassword123!',
            mobile_number='9855500002',
        )
        self.peer.university = self.cu
        self.peer.university_email = 'pwconc2@cuchd.in'
        self.peer.is_student_verified = True
        self.peer.student_verified_at = timezone.now()
        self.peer.save()

        from accounts.agreement_service import record_user_agreements
        record_user_agreements(self.user)
        record_user_agreements(self.peer)

        self.listing = Listing.objects.create(
            seller=self.peer,
            title='Drafting Kit',
            description='Desc',
            category='Miscellaneous',
            listing_type=Listing.ListingType.SELL,
            price='300.00',
        )
        self.conv = Conversation.objects.create(
            buyer=self.user,
            seller=self.peer,
            listing=self.listing,
            listing_title=self.listing.title,
        )

    def test_concurrent_confirm_and_refresh_race_protection(self):
        from concurrent.futures import ThreadPoolExecutor
        from django.contrib.auth.tokens import default_token_generator
        from django.db import connections
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode
        from rest_framework.test import APIClient
        from accounts.password_reset_service import PasswordRecoveryError, confirm_password_reset
        from accounts.views import get_tokens_for_user

        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)

        def submit_confirm(_i):
            connections.close_all()
            try:
                confirm_password_reset(
                    raw_uid=uid,
                    raw_token=token,
                    new_password='ConcurrentPassword#2026',
                    confirm_password='ConcurrentPassword#2026',
                )
                return 'ok'
            except PasswordRecoveryError:
                return 'rejected'
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=4) as pool:
            outcomes = list(pool.map(submit_confirm, range(4)))

        self.assertEqual(outcomes.count('ok'), 1)
        self.assertEqual(outcomes.count('rejected'), 3)

        # Concurrent refresh vs password reset: rotated tokens cannot outlive incremented auth_version
        self.user.refresh_from_db()
        tokens = get_tokens_for_user(self.user)
        uid2 = urlsafe_base64_encode(force_bytes(self.user.pk))
        token2 = default_token_generator.make_token(self.user)

        def do_refresh():
            connections.close_all()
            c = APIClient()
            c.cookies['refresh_token'] = tokens['refresh']
            r = c.post('/api/accounts/token/refresh/')
            connections.close_all()
            return r

        def do_reset():
            connections.close_all()
            confirm_password_reset(
                raw_uid=uid2,
                raw_token=token2,
                new_password='FinalConcurrentPassword#2026',
                confirm_password='FinalConcurrentPassword#2026',
            )
            connections.close_all()
            return 'reset_done'

        with ThreadPoolExecutor(max_workers=2) as pool:
            f_ref = pool.submit(do_refresh)
            f_res = pool.submit(do_reset)
            ref_res = f_ref.result()
            self.assertEqual(f_res.result(), 'reset_done')

        # Even if refresh happened microseconds BEFORE reset, its resulting access token MUST now fail (401)!
        if ref_res.status_code == 200:
            check_client = APIClient()
            self.assertEqual(
                check_client.get('/api/accounts/me/', HTTP_AUTHORIZATION=f"Bearer {ref_res.json()['access']}").status_code,
                401,
            )

    async def test_websocket_ticket_and_active_socket_invalidation_on_password_reset(self):
        from asgiref.sync import sync_to_async
        from channels.testing import WebsocketCommunicator
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode
        from rest_framework.test import APIClient
        from accounts.password_reset_service import confirm_password_reset
        from config.asgi import application

        def get_ticket(u):
            c = APIClient()
            c.force_authenticate(user=u)
            return c.post('/api/chat/ws-ticket/').json()['ticket']

        # Mint two tickets BEFORE reset: one used before reset (socket stays open), one unused after reset
        live_ticket = await sync_to_async(get_ticket)(self.user)
        unused_ticket = await sync_to_async(get_ticket)(self.user)
        peer_ticket = await sync_to_async(get_ticket)(self.peer)

        comm_user = WebsocketCommunicator(application, f'/ws/chat/{self.conv.id}/?ticket={live_ticket}')
        comm_peer = WebsocketCommunicator(application, f'/ws/chat/{self.conv.id}/?ticket={peer_ticket}')
        ok1, _ = await comm_user.connect()
        ok2, _ = await comm_peer.connect()
        self.assertTrue(ok1 and ok2)

        # Perform password reset -> increments auth_version
        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = await sync_to_async(default_token_generator.make_token)(self.user)
        await sync_to_async(confirm_password_reset)(
            raw_uid=uid,
            raw_token=token,
            new_password='WsRevokePassword#2026',
            confirm_password='WsRevokePassword#2026',
        )

        # 1. Previously issued unused WS ticket rejected on connect (4001)
        comm_stale_ticket = WebsocketCommunicator(application, f'/ws/chat/{self.conv.id}/?ticket={unused_ticket}')
        ok_stale, close_stale = await comm_stale_ticket.connect()
        self.assertFalse(ok_stale)
        self.assertEqual(close_stale, 4001)

        # 2. Peer broadcasts private message -> already-connected revoked socket closes (4001) WITHOUT receiving it!
        await comm_peer.send_json_to({'content': 'Private message after user password reset'})
        peer_echo = await comm_peer.receive_json_from()
        self.assertEqual(peer_echo['type'], 'chat_message')

        revoked_output = await comm_user.receive_output()
        self.assertEqual(revoked_output['type'], 'websocket.close')
        self.assertEqual(revoked_output['code'], 4001)

        await comm_peer.disconnect()


class LegalAgreementTests(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model
        from django.utils import timezone
        from rest_framework.test import APIClient
        from accounts.models import University

        self.User = get_user_model()
        self.client = APIClient()
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={'name': 'Chandigarh University', 'city': 'Mohali', 'state': 'Punjab', 'is_active': True},
        )
        self.legacy_verified = self.User.objects.create_user(
            email='legacy.verified@gmail.com',
            username='legacy_verified',
            password='StrongPassword123!',
            mobile_number='9888800001',
        )
        self.legacy_verified.university = self.cu
        self.legacy_verified.university_email = 'legacy.verified@cuchd.in'
        self.legacy_verified.is_student_verified = True
        self.legacy_verified.student_verified_at = timezone.now()
        self.legacy_verified.save()

        self.inactive_user = self.User.objects.create_user(
            email='legal.inactive@gmail.com',
            username='legal_inactive',
            password='StrongPassword123!',
            mobile_number='9888800002',
            is_active=False,
        )

    def test_public_legal_endpoints_and_no_fabricated_contact_details(self):
        res = self.client.get('/api/accounts/legal/current/')
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body['terms_version'], '1.0')
        self.assertEqual(body['privacy_policy_version'], '1.0')
        self.assertTrue(body['is_draft'])
        self.assertFalse(body['contact']['is_configured'])
        self.assertEqual(body['contact']['support_email'], '')
        self.assertTrue(len(body['privacy_policy']['sections']) >= 15)
        self.assertTrue(len(body['terms']['sections']) >= 16)
        self.assertTrue(body['terms']['content_hash'])
        self.assertTrue(body['privacy_policy']['content_hash'])

        # Unauthenticated status/accept must be rejected
        self.assertEqual(self.client.get('/api/accounts/legal/status/').status_code, 401)
        self.assertEqual(self.client.post('/api/accounts/legal/accept/', {}, format='json').status_code, 401)

    def test_signup_requires_both_agreements_valid_versions_and_is_atomic(self):
        from datetime import timedelta
        from django.utils import timezone
        from accounts.models import LegalDocumentVersion, UserAgreement

        base_payload = {
            'username': 'legal_signup_user',
            'email': 'legal.signup@gmail.com',
            'mobile_number': '9888800010',
            'password': 'StrongPassword123!',
            'confirm_password': 'StrongPassword123!',
            'accept_terms': True,
            'acknowledge_privacy': True,
            'terms_version': '1.0',
            'privacy_policy_version': '1.0',
        }

        # 1. Missing Terms acceptance fails cleanly with zero orphaned User or UserAgreement
        missing_terms = {**base_payload, 'accept_terms': False}
        res1 = self.client.post('/api/accounts/signup/', missing_terms, format='json')
        self.assertEqual(res1.status_code, 400)
        self.assertFalse(self.User.objects.filter(email='legal.signup@gmail.com').exists())
        self.assertEqual(UserAgreement.objects.count(), 0)

        # 2. Missing Privacy acknowledgment fails
        missing_priv = {**base_payload, 'acknowledge_privacy': False}
        res2 = self.client.post('/api/accounts/signup/', missing_priv, format='json')
        self.assertEqual(res2.status_code, 400)
        self.assertFalse(self.User.objects.filter(email='legal.signup@gmail.com').exists())

        # 3. Unsupported / stale version fails
        stale_ver = {**base_payload, 'terms_version': '0.9'}
        res3 = self.client.post('/api/accounts/signup/', stale_ver, format='json')
        self.assertEqual(res3.status_code, 400)
        self.assertFalse(self.User.objects.filter(email='legal.signup@gmail.com').exists())

        # 4. Simulate failed agreement persistence mid-signup -> rollback prevents orphaned User
        with patch('accounts.serializers.record_user_agreements', side_effect=RuntimeError('Simulated DB failure')):
            with self.assertRaises(RuntimeError):
                self.client.post('/api/accounts/signup/', base_payload, format='json')
        self.assertFalse(self.User.objects.filter(email='legal.signup@gmail.com').exists())

        # 5. Valid signup creates user + both distinct agreement rows + immutable snapshot links
        client_spoof_time = (timezone.now() - timedelta(days=365)).isoformat()
        before = timezone.now()
        ok_res = self.client.post(
            '/api/accounts/signup/',
            {**base_payload, 'recorded_at': client_spoof_time},
            format='json',
        )
        after = timezone.now()
        self.assertEqual(ok_res.status_code, 201)
        data = ok_res.json()
        self.assertFalse(data['user']['agreement_status']['requires_acceptance'])
        self.assertTrue(data['user']['agreement_status']['terms_accepted'])
        self.assertTrue(data['user']['agreement_status']['privacy_acknowledged'])

        created_user = self.User.objects.get(email='legal.signup@gmail.com')
        agreements = list(UserAgreement.objects.filter(user=created_user))
        self.assertEqual(len(agreements), 2)
        terms_row = next(a for a in agreements if a.document_type == UserAgreement.DocumentType.TERMS)
        priv_row = next(a for a in agreements if a.document_type == UserAgreement.DocumentType.PRIVACY_POLICY)
        self.assertEqual(terms_row.action, UserAgreement.Action.ACCEPTED)
        self.assertEqual(priv_row.action, UserAgreement.Action.ACKNOWLEDGED)
        self.assertEqual(terms_row.document_version, '1.0')
        self.assertEqual(priv_row.document_version, '1.0')
        self.assertGreaterEqual(terms_row.recorded_at, before - timedelta(seconds=2))
        self.assertLessEqual(terms_row.recorded_at, after + timedelta(seconds=2))
        self.assertIsNotNone(terms_row.document_snapshot)
        self.assertTrue(terms_row.document_content_hash)
        self.assertEqual(LegalDocumentVersion.objects.count(), 2)

    def test_google_signup_cannot_bypass_agreements_while_existing_google_users_login_cleanly(self):
        from accounts.models import UserAgreement
        from accounts.agreement_service import record_user_agreements

        with patch('accounts.views.verify_firebase_token') as mock_verify:
            mock_verify.return_value = {
                'uid': 'google-new-legal-uid',
                'email': 'google.new.legal@gmail.com',
                'name': 'Google Legal Student',
                'email_verified': True,
                'firebase': {'sign_in_provider': 'google.com'},
            }

            # 1. Brand new Google user without agreements gets 428 and NO account is created
            res_blocked = self.client.post(
                '/api/accounts/google/',
                {'id_token': 'tok-new-1'},
                format='json',
            )
            self.assertEqual(res_blocked.status_code, 428)
            self.assertEqual(res_blocked.json().get('code'), 'legal_agreement_required')
            self.assertFalse(self.User.objects.filter(email='google.new.legal@gmail.com').exists())
            self.assertEqual(UserAgreement.objects.count(), 0)

            # 2. Brand new Google user WITH agreements creates account cleanly with unusable password & agreements
            res_created = self.client.post(
                '/api/accounts/google/',
                {
                    'id_token': 'tok-new-2',
                    'accept_terms': True,
                    'acknowledge_privacy': True,
                    'terms_version': '1.0',
                    'privacy_policy_version': '1.0',
                },
                format='json',
            )
            self.assertEqual(res_created.status_code, 200)
            g_user = self.User.objects.get(email='google.new.legal@gmail.com')
            self.assertFalse(g_user.has_usable_password())
            self.assertEqual(UserAgreement.objects.filter(user=g_user).count(), 2)

            # 3. Subsequent Login page "Continue with Google" (without checkboxes) succeeds in 1 click
            res_login_again = self.client.post(
                '/api/accounts/google/',
                {'id_token': 'tok-existing'},
                format='json',
            )
            self.assertEqual(res_login_again.status_code, 200)
            self.assertFalse(res_login_again.json()['user']['agreement_status']['requires_acceptance'])

            # 4. Existing email-verified linking still blocks unverified Google claims & preserves non-accepted status cleanly
            mock_verify.return_value = {
                'uid': 'google-legacy-uid',
                'email': 'legacy.verified@gmail.com',
                'name': 'Legacy Verified',
                'email_verified': True,
                'firebase': {'sign_in_provider': 'google.com'},
            }
            res_existing_pending = self.client.post(
                '/api/accounts/google/',
                {'id_token': 'tok-legacy'},
                format='json',
            )
            self.assertEqual(res_existing_pending.status_code, 200)
            self.assertTrue(res_existing_pending.json()['user']['agreement_status']['requires_acceptance'])
            record_user_agreements(self.legacy_verified)

    def test_existing_user_enforcement_idempotency_version_history_and_admin_readonly(self):
        from django.contrib.admin.sites import AdminSite
        from accounts.admin import UserAgreementAdmin
        from accounts.legal_documents import LEGAL_DOCUMENT_REGISTRY
        from accounts.models import LegalDocumentVersion, UserAgreement

        # Existing user without agreements is NOT falsely marked accepted
        self.client.force_authenticate(user=self.legacy_verified)
        status_res = self.client.get('/api/accounts/legal/status/')
        self.assertEqual(status_res.status_code, 200)
        self.assertTrue(status_res.json()['requires_acceptance'])

        # Restricted Marketplace / Wishlist / Notification / Request / Chat endpoints reject with 403 legal_agreement_required
        for method, url, payload in [
            ('get', '/api/listings/my-listings/', None),
            ('get', '/api/listings/wishlist/', None),
            ('get', '/api/listings/wishlist/ids/', None),
            ('post', '/api/listings/', {'title': 'Blocked'}),
            ('post', '/api/requests/', {'title': 'Blocked'}),
            ('get', '/api/notifications/', None),
            ('get', '/api/chat/conversations/', None),
            ('post', '/api/chat/ws-ticket/', {}),
        ]:
            res = getattr(self.client, method)(url, payload, format='json')
            self.assertEqual(res.status_code, 403, f"Expected 403 on {method.upper()} {url}, got {res.status_code}")
            self.assertEqual(res.json().get('code'), 'legal_agreement_required')

        # Public browse, /me/, password recovery, and logout remain open
        self.assertEqual(self.client.get('/api/listings/').status_code, 200)
        self.assertEqual(self.client.get('/api/accounts/me/').status_code, 200)

        # Inactive user cannot exploit /legal/accept/ or /legal/status/
        self.client.force_authenticate(user=self.inactive_user)
        self.assertEqual(self.client.get('/api/accounts/legal/status/').status_code, 403)
        self.assertEqual(
            self.client.post(
                '/api/accounts/legal/accept/',
                {
                    'accept_terms': True,
                    'acknowledge_privacy': True,
                    'terms_version': '1.0',
                    'privacy_policy_version': '1.0',
                },
                format='json',
            ).status_code,
            403,
        )

        # Switch back to legacy_verified: stale version rejected, spoofed user_id ignored, idempotent, auth_version unchanged
        self.client.force_authenticate(user=self.legacy_verified)
        initial_auth_version = self.legacy_verified.auth_version
        self.assertEqual(
            self.client.post(
                '/api/accounts/legal/accept/',
                {
                    'accept_terms': True,
                    'acknowledge_privacy': True,
                    'terms_version': '0.9',
                    'privacy_policy_version': '1.0',
                },
                format='json',
            ).status_code,
            400,
        )

        accept_payload = {
            'user': self.inactive_user.id,
            'user_id': self.inactive_user.id,
            'accept_terms': True,
            'acknowledge_privacy': True,
            'terms_version': '1.0',
            'privacy_policy_version': '1.0',
        }
        acc1 = self.client.post('/api/accounts/legal/accept/', accept_payload, format='json')
        acc2 = self.client.post('/api/accounts/legal/accept/', accept_payload, format='json')
        self.assertEqual(acc1.status_code, 200)
        self.assertEqual(acc2.status_code, 200)
        self.assertEqual(UserAgreement.objects.filter(user=self.legacy_verified).count(), 2)
        self.assertEqual(UserAgreement.objects.filter(user=self.inactive_user).count(), 0)
        self.legacy_verified.refresh_from_db()
        self.assertEqual(self.legacy_verified.auth_version, initial_auth_version)

        # Marketplace access succeeds after acceptance
        self.assertEqual(self.client.get('/api/listings/wishlist/ids/').status_code, 200)

        # Version bump to 2.0 forces re-acceptance and preserves historical v1.0 records & snapshots
        v2_terms = {
            'document_type': 'TERMS',
            'version': '2.0',
            'title': 'Terms of Service v2',
            'effective_date': '2027-01-01',
            'summary_of_changes': 'Updated marketplace terms v2.',
            'sections': [{'id': 's1', 'number': '1', 'title': 'V2 Terms', 'paragraphs': ['V2 body']}],
        }
        with patch.dict(LEGAL_DOCUMENT_REGISTRY, {('TERMS', '2.0'): v2_terms}):
            with override_settings(LEGAL_TERMS_VERSION='2.0'):
                self.assertEqual(self.client.get('/api/listings/wishlist/ids/').status_code, 403)
                acc_v2 = self.client.post(
                    '/api/accounts/legal/accept/',
                    {
                        'accept_terms': True,
                        'acknowledge_privacy': True,
                        'terms_version': '2.0',
                        'privacy_policy_version': '1.0',
                    },
                    format='json',
                )
                self.assertEqual(acc_v2.status_code, 200)
                # Historical v1.0 TERMS row preserved alongside new v2.0 TERMS row
                self.assertEqual(
                    UserAgreement.objects.filter(
                        user=self.legacy_verified,
                        document_type=UserAgreement.DocumentType.TERMS,
                    ).count(),
                    2,
                )
                self.assertTrue(
                    LegalDocumentVersion.objects.filter(document_type='TERMS', version='1.0').exists()
                )
                self.assertTrue(
                    LegalDocumentVersion.objects.filter(document_type='TERMS', version='2.0').exists()
                )

        # Admin read-only enforcement
        admin_inst = UserAgreementAdmin(UserAgreement, AdminSite())
        self.assertFalse(admin_inst.has_add_permission(None))
        self.assertFalse(admin_inst.has_change_permission(None))

        # Deployment check verifies W001 & W002 warnings vanish once approved & contact info configured
        with override_settings(LEGAL_DOCUMENTS_APPROVED=False, PLATFORM_OPERATOR_NAME=''):
            from accounts.checks import check_legal_launch_readiness
            warns = check_legal_launch_readiness(None)
            self.assertEqual({w.id for w in warns}, {'accounts.W001', 'accounts.W002'})

        with override_settings(
            LEGAL_DOCUMENTS_APPROVED=True,
            PLATFORM_OPERATOR_NAME='Test Campus Ventures',
            SUPPORT_EMAIL='support@example.org',
            PRIVACY_CONTACT_EMAIL='privacy@example.org',
            GRIEVANCE_CONTACT_NAME='Grievance Officer',
            GRIEVANCE_CONTACT_EMAIL='grievance@example.org',
            PLATFORM_CONTACT_ADDRESS='Campus Road, Mohali',
        ):
            from accounts.checks import check_legal_launch_readiness
            self.assertEqual(check_legal_launch_readiness(None), [])


class LegalAgreementWebSocketTests(TransactionTestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model
        from django.utils import timezone
        from accounts.models import University
        from accounts.agreement_service import record_user_agreements
        from chat.models import Conversation
        from listings.models import Listing

        self.User = get_user_model()
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={'name': 'Chandigarh University', 'city': 'Mohali', 'state': 'Punjab', 'is_active': True},
        )
        self.buyer = self.User.objects.create_user(
            email='wslegal1@gmail.com',
            username='ws_legal_1',
            password='StrongPassword123!',
            mobile_number='9899900001',
        )
        self.buyer.university = self.cu
        self.buyer.university_email = 'wslegal1@cuchd.in'
        self.buyer.is_student_verified = True
        self.buyer.student_verified_at = timezone.now()
        self.buyer.save()
        record_user_agreements(self.buyer)

        self.seller = self.User.objects.create_user(
            email='wslegal2@gmail.com',
            username='ws_legal_2',
            password='StrongPassword123!',
            mobile_number='9899900002',
        )
        self.seller.university = self.cu
        self.seller.university_email = 'wslegal2@cuchd.in'
        self.seller.is_student_verified = True
        self.seller.student_verified_at = timezone.now()
        self.seller.save()
        record_user_agreements(self.seller)

        self.listing = Listing.objects.create(
            seller=self.seller,
            title='Legal Test Book',
            description='Textbook',
            category='Books & Study Materials',
            listing_type=Listing.ListingType.SELL,
            price='200.00',
        )
        self.conv = Conversation.objects.create(
            buyer=self.buyer,
            seller=self.seller,
            listing=self.listing,
            listing_title=self.listing.title,
        )

    async def test_websocket_blocks_ticket_and_active_socket_when_agreement_missing(self):
        from asgiref.sync import sync_to_async
        from channels.testing import WebsocketCommunicator
        from rest_framework.test import APIClient
        from accounts.legal_documents import LEGAL_DOCUMENT_REGISTRY
        from config.asgi import application

        def get_ticket(u):
            c = APIClient()
            c.force_authenticate(user=u)
            return c.post('/api/chat/ws-ticket/').json()['ticket']

        buyer_ticket_pre = await sync_to_async(get_ticket)(self.buyer)
        buyer_live_ticket = await sync_to_async(get_ticket)(self.buyer)
        seller_ticket = await sync_to_async(get_ticket)(self.seller)

        comm_live = WebsocketCommunicator(application, f'/ws/chat/{self.conv.id}/?ticket={buyer_live_ticket}')
        comm_seller = WebsocketCommunicator(application, f'/ws/chat/{self.conv.id}/?ticket={seller_ticket}')
        ok1, _ = await comm_live.connect()
        ok2, _ = await comm_seller.connect()
        self.assertTrue(ok1 and ok2)

        v2_terms = {
            'document_type': 'TERMS',
            'version': '2.0',
            'title': 'Terms v2',
            'effective_date': '2027-01-01',
            'summary_of_changes': 'Updated terms',
            'sections': [{'id': 's1', 'number': '1', 'title': 'V2', 'paragraphs': ['V2']}],
        }
        with patch.dict(LEGAL_DOCUMENT_REGISTRY, {('TERMS', '2.0'): v2_terms}):
            with override_settings(LEGAL_TERMS_VERSION='2.0'):
                # Pre-issued ticket cannot connect once new Terms version is enforced
                comm_pre = WebsocketCommunicator(application, f'/ws/chat/{self.conv.id}/?ticket={buyer_ticket_pre}')
                ok_pre, close_pre = await comm_pre.connect()
                self.assertFalse(ok_pre)
                self.assertEqual(close_pre, 4001)

                # Connected socket cannot send messages once agreement is missing
                await comm_live.send_json_to({'content': 'Attempt without accepting v2'})
                err_msg = await comm_live.receive_json_from()
                self.assertEqual(err_msg.get('code'), 'legal_agreement_required')
                close_frame = await comm_live.receive_output()
                self.assertEqual(close_frame['type'], 'websocket.close')
                self.assertEqual(close_frame['code'], 4003)

        await comm_seller.disconnect()


class SecurityAuditHardeningTests(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model
        from django.core.cache import cache
        from django.utils import timezone
        from rest_framework.test import APIClient
        from accounts.agreement_service import record_user_agreements
        from accounts.models import University

        cache.clear()
        self.User = get_user_model()
        self.client = APIClient()
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={'name': 'Chandigarh University', 'city': 'Mohali', 'state': 'Punjab', 'is_active': True},
        )
        self.user = self.User.objects.create_user(
            email='audit.student@gmail.com',
            username='audit_student',
            password='StrongPassword123!',
            mobile_number='9871100001',
        )
        self.user.university = self.cu
        self.user.university_email = 'audit.student@cuchd.in'
        self.user.is_student_verified = True
        self.user.student_verified_at = timezone.now()
        self.user.save()
        record_user_agreements(self.user)

        self.inactive_user = self.User.objects.create_user(
            email='audit.inactive@gmail.com',
            username='audit_inactive',
            password='StrongPassword123!',
            mobile_number='9871100002',
            is_active=False,
        )

    def tearDown(self):
        from django.core.cache import cache
        cache.clear()

    def test_login_throttling_case_insensitive_duplicate_signup_and_mass_assignment(self):
        from django.core.cache import cache

        # 1. Mass-assignment fields cannot elevate privileges via signup or /me/
        signup_res = self.client.post(
            '/api/accounts/signup/',
            {
                'username': 'MassAssignUser',
                'email': 'Alice.Audit@Gmail.com',
                'mobile_number': '9871100010',
                'password': 'StrongPassword123!',
                'confirm_password': 'StrongPassword123!',
                'accept_terms': True,
                'acknowledge_privacy': True,
                'terms_version': '1.0',
                'privacy_policy_version': '1.0',
                'is_staff': True,
                'is_superuser': True,
                'is_student_verified': True,
                'auth_version': 99,
                'firebase_uid': 'spoofed-uid',
            },
            format='json',
            REMOTE_ADDR='10.90.0.1',
        )
        self.assertEqual(signup_res.status_code, 201)
        created = self.User.objects.get(username='MassAssignUser')
        self.assertEqual(created.email, 'alice.audit@gmail.com')
        self.assertFalse(created.is_staff)
        self.assertFalse(created.is_superuser)
        self.assertFalse(created.is_student_verified)
        self.assertEqual(created.auth_version, 1)
        self.assertIsNone(created.firebase_uid)

        # Case-variant duplicate email fails cleanly with 400 (not 500 IntegrityError)
        dup_res = self.client.post(
            '/api/accounts/signup/',
            {
                'username': 'AliceVariant',
                'email': 'ALICE.AUDIT@gmail.com',
                'mobile_number': '9871100011',
                'password': 'StrongPassword123!',
                'confirm_password': 'StrongPassword123!',
                'accept_terms': True,
                'acknowledge_privacy': True,
                'terms_version': '1.0',
                'privacy_policy_version': '1.0',
            },
            format='json',
            REMOTE_ADDR='10.90.0.2',
        )
        self.assertEqual(dup_res.status_code, 400)

        # /me/ PATCH ignores privileged fields
        self.client.force_authenticate(user=created)
        me_patch = self.client.patch(
            '/api/accounts/me/',
            {'is_staff': True, 'is_student_verified': True, 'auth_version': 999},
            format='json',
        )
        self.assertEqual(me_patch.status_code, 200)
        created.refresh_from_db()
        self.assertFalse(created.is_staff)
        self.assertFalse(created.is_student_verified)
        self.assertEqual(created.auth_version, 1)
        self.client.force_authenticate(user=None)

        # 2. Login brute-force throttling triggers 429 cleanly
        cache.clear()
        with override_settings(LOGIN_THROTTLE_RATE='3/min', LOGIN_IDENTIFIER_THROTTLE_RATE='3/min'):
            from accounts.throttles import LoginIPThrottle, LoginIdentifierThrottle
            LoginIPThrottle.rate = '3/min'
            LoginIdentifierThrottle.rate = '3/min'
            try:
                for _ in range(3):
                    r = self.client.post(
                        '/api/accounts/login/',
                        {'identifier': 'audit.student@gmail.com', 'password': 'WrongPassword!'},
                        format='json',
                        REMOTE_ADDR='10.90.0.50',
                    )
                    self.assertEqual(r.status_code, 401)
                throttled = self.client.post(
                    '/api/accounts/login/',
                    {'identifier': 'audit.student@gmail.com', 'password': 'WrongPassword!'},
                    format='json',
                    REMOTE_ADDR='10.90.0.50',
                )
                self.assertEqual(throttled.status_code, 429)
                self.assertIn('Retry-After', throttled)
            finally:
                LoginIPThrottle.rate = None
                LoginIdentifierThrottle.rate = None

    def test_google_strict_claims_inactive_no_mutation_and_uid_conflict(self):
        with patch('accounts.views.verify_firebase_token') as mock_vf:
            # 1. Missing sign_in_provider claim -> 401
            mock_vf.return_value = {
                'uid': 'uid-no-prov',
                'email': 'noprov@gmail.com',
                'email_verified': True,
            }
            self.assertEqual(
                self.client.post('/api/accounts/google/', {'id_token': 't1'}, format='json').status_code,
                401,
            )

            # 2. Non-google provider -> 401
            mock_vf.return_value = {
                'uid': 'uid-phone-prov',
                'email': 'phoneprov@gmail.com',
                'email_verified': True,
                'firebase': {'sign_in_provider': 'password'},
            }
            self.assertEqual(
                self.client.post('/api/accounts/google/', {'id_token': 't2'}, format='json').status_code,
                401,
            )

            # 3. Omitted email_verified claim -> 401
            mock_vf.return_value = {
                'uid': 'uid-no-ev',
                'email': 'noev@gmail.com',
                'firebase': {'sign_in_provider': 'google.com'},
            }
            self.assertEqual(
                self.client.post('/api/accounts/google/', {'id_token': 't3'}, format='json').status_code,
                401,
            )

            # 4. Inactive account email match -> 401 and MUST NOT set firebase_uid
            mock_vf.return_value = {
                'uid': 'uid-inactive-target',
                'email': 'audit.inactive@gmail.com',
                'email_verified': True,
                'firebase': {'sign_in_provider': 'google.com'},
            }
            self.assertEqual(
                self.client.post('/api/accounts/google/', {'id_token': 't4'}, format='json').status_code,
                401,
            )
            self.inactive_user.refresh_from_db()
            self.assertIsNone(self.inactive_user.firebase_uid)

            # 5. Refuse overwriting established different firebase_uid
            self.user.firebase_uid = 'established-google-uid'
            self.user.save(update_fields=['firebase_uid'])
            mock_vf.return_value = {
                'uid': 'different-attacker-uid',
                'email': 'audit.student@gmail.com',
                'email_verified': True,
                'firebase': {'sign_in_provider': 'google.com'},
            }
            conflict = self.client.post('/api/accounts/google/', {'id_token': 't5'}, format='json')
            self.assertEqual(conflict.status_code, 403)
            self.assertEqual(conflict.json().get('code'), 'firebase_uid_mismatch')
            self.user.refresh_from_db()
            self.assertEqual(self.user.firebase_uid, 'established-google-uid')

    def test_refresh_rotation_blacklist_logout_revocation_and_origin_guard(self):
        login_res = self.client.post(
            '/api/accounts/login/',
            {'identifier': 'audit.student@gmail.com', 'password': 'StrongPassword123!'},
            format='json',
            REMOTE_ADDR='10.91.0.1',
        )
        self.assertEqual(login_res.status_code, 200)
        old_refresh = login_res.cookies['refresh_token'].value
        access_1 = login_res.json()['access']

        # Untrusted cross-site Origin rejected with 403 on refresh & logout
        self.client.cookies['refresh_token'] = old_refresh
        bad_origin_res = self.client.post(
            '/api/accounts/token/refresh/',
            {},
            format='json',
            HTTP_ORIGIN='https://evil.example',
        )
        self.assertEqual(bad_origin_res.status_code, 403)
        self.assertEqual(bad_origin_res.json().get('code'), 'untrusted_origin')

        # Valid refresh rotates token and blacklists old_refresh
        ok_refresh = self.client.post(
            '/api/accounts/token/refresh/',
            {},
            format='json',
            HTTP_ORIGIN='http://localhost:5173',
        )
        self.assertEqual(ok_refresh.status_code, 200)
        rotated_refresh = ok_refresh.cookies['refresh_token'].value
        self.assertNotEqual(rotated_refresh, old_refresh)

        # Replay of old_refresh MUST fail with 401
        self.client.cookies['refresh_token'] = old_refresh
        replay_res = self.client.post('/api/accounts/token/refresh/', {}, format='json')
        self.assertEqual(replay_res.status_code, 401)

        # Logout with rotated_refresh blacklists rotated_refresh
        self.client.cookies['refresh_token'] = rotated_refresh
        logout_res = self.client.post(
            '/api/accounts/logout/',
            {},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {access_1}',
            HTTP_ORIGIN='http://localhost:5173',
        )
        self.assertEqual(logout_res.status_code, 200)

        self.client.cookies['refresh_token'] = rotated_refresh
        after_logout = self.client.post('/api/accounts/token/refresh/', {}, format='json')
        self.assertEqual(after_logout.status_code, 401)

    def test_university_deactivation_and_legal_draft_to_approved_transition(self):
        from accounts.agreement_service import get_user_agreement_status, has_accepted_current_legal_agreements

        # Deactivating user's university immediately blocks IsVerifiedStudent endpoints
        self.client.force_authenticate(user=self.user)
        self.cu.is_active = False
        self.cu.save(update_fields=['is_active'])
        try:
            blocked_sell = self.client.post(
                '/api/listings/',
                {
                    'title': 'Blocked Uni Item',
                    'description': 'Desc',
                    'category': 'Miscellaneous',
                    'listing_type': 'SELL',
                    'price': '100.00',
                },
                format='json',
            )
            self.assertEqual(blocked_sell.status_code, 403)
            self.assertEqual(blocked_sell.json().get('code'), 'student_verification_required')
        finally:
            self.cu.is_active = True
            self.cu.save(update_fields=['is_active'])

        # Accepting DRAFT v1.0 must NOT satisfy LEGAL_DOCUMENTS_APPROVED=True without matching approved hash/status
        self.assertTrue(has_accepted_current_legal_agreements(self.user))
        with override_settings(LEGAL_DOCUMENTS_APPROVED=True):
            self.assertFalse(has_accepted_current_legal_agreements(self.user))
            self.assertTrue(get_user_agreement_status(self.user)['requires_acceptance'])

    def test_health_endpoints_body_size_cap_production_fail_fast_and_cleanup(self):
        from datetime import timedelta
        from io import StringIO
        from django.core.exceptions import ImproperlyConfigured
        from django.core.management import call_command
        from django.utils import timezone
        from accounts.checks import validate_production_configuration
        from accounts.models import VerificationAttemptLog
        from listings.models import ContactAttemptLog, ContactRevealLog, ImageUploadAttemptLog, Listing

        # 1. Health endpoints & defensive response headers
        live = self.client.get('/health/live/')
        self.assertEqual(live.status_code, 200)
        self.assertEqual(live.json(), {'status': 'ok'})
        self.assertEqual(live['X-Content-Type-Options'], 'nosniff')
        self.assertEqual(live['Referrer-Policy'], 'strict-origin-when-cross-origin')

        ready = self.client.get('/health/ready/')
        self.assertEqual(ready.status_code, 200)
        self.assertEqual(ready.json(), {'status': 'ready'})

        # 2. RequestSizeAndSecurityHeadersMiddleware caps oversized JSON
        with override_settings(MAX_JSON_BODY_BYTES=256):
            oversized = self.client.post(
                '/api/accounts/login/',
                {'identifier': 'a@b.com', 'password': 'x' * 500},
                format='json',
            )
            self.assertEqual(oversized.status_code, 413)
            self.assertEqual(oversized.json().get('code'), 'payload_too_large')

        # 3. Production fail-fast validation rejects weak key or wildcard host
        with override_settings(DEBUG=False, SECRET_KEY='django-insecure-weak', ALLOWED_HOSTS=['*']):
            with self.assertRaises(ImproperlyConfigured):
                validate_production_configuration()

        # 4. ContactRevealLog preserves distinct-seller count on Listing delete + cleanup_security_logs respects retention
        listing = Listing.objects.create(
            seller=self.user,
            title='Cleanup Test Item',
            description='Desc',
            category='Miscellaneous',
            listing_type='SELL',
            price='150.00',
        )
        old_time = timezone.now() - timedelta(days=100)
        v_old = VerificationAttemptLog.objects.create(user=self.user, ip_address='127.0.0.1')
        VerificationAttemptLog.objects.filter(pk=v_old.pk).update(created_at=old_time)
        v_new = VerificationAttemptLog.objects.create(user=self.user, ip_address='127.0.0.1')

        c_rev = ContactRevealLog.objects.create(viewer=self.user, seller=self.inactive_user, listing=listing)
        ContactRevealLog.objects.filter(pk=c_rev.pk).update(created_at=old_time)
        listing.delete()
        c_rev.refresh_from_db()
        self.assertIsNone(c_rev.listing_id)

        c_att = ContactAttemptLog.objects.create(viewer=self.user, request_ip='127.0.0.1')
        ContactAttemptLog.objects.filter(pk=c_att.pk).update(created_at=old_time)
        i_log = ImageUploadAttemptLog.objects.create(user=self.user, request_ip='127.0.0.1')
        ImageUploadAttemptLog.objects.filter(pk=i_log.pk).update(created_at=old_time)

        dry_out = StringIO()
        call_command('cleanup_security_logs', '--days', '90', '--dry-run', stdout=dry_out)
        self.assertEqual(VerificationAttemptLog.objects.count(), 2)

        real_out = StringIO()
        call_command('cleanup_security_logs', '--days', '90', stdout=real_out)
        self.assertEqual(list(VerificationAttemptLog.objects.values_list('pk', flat=True)), [v_new.pk])
        self.assertEqual(ContactRevealLog.objects.count(), 0)
        self.assertEqual(ContactAttemptLog.objects.count(), 0)
        self.assertEqual(ImageUploadAttemptLog.objects.count(), 0)


class SecurityWebSocketAndConcurrencyTests(TransactionTestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model
        from django.core.cache import cache
        from django.utils import timezone
        from accounts.agreement_service import record_user_agreements
        from accounts.models import University
        from chat.models import Conversation
        from listings.models import Listing

        cache.clear()
        self.User = get_user_model()
        self.cu, _ = University.objects.get_or_create(
            slug='chandigarh-university',
            defaults={'name': 'Chandigarh University', 'city': 'Mohali', 'state': 'Punjab', 'is_active': True},
        )
        self.seller = self.User.objects.create_user(
            email='secconc.seller@gmail.com',
            username='secconc_seller',
            password='StrongPassword123!',
            mobile_number='9860000001',
        )
        self.seller.university = self.cu
        self.seller.university_email = 'secconcseller@cuchd.in'
        self.seller.is_student_verified = True
        self.seller.student_verified_at = timezone.now()
        self.seller.save()
        record_user_agreements(self.seller)

        self.buyer1 = self.User.objects.create_user(
            email='secconc.buyer1@gmail.com',
            username='secconc_buyer1',
            password='StrongPassword123!',
            mobile_number='9860000002',
        )
        self.buyer1.university = self.cu
        self.buyer1.university_email = 'secconcbuyer1@cuchd.in'
        self.buyer1.is_student_verified = True
        self.buyer1.student_verified_at = timezone.now()
        self.buyer1.save()
        record_user_agreements(self.buyer1)

        self.buyer2 = self.User.objects.create_user(
            email='secconc.buyer2@gmail.com',
            username='secconc_buyer2',
            password='StrongPassword123!',
            mobile_number='9860000003',
        )
        self.buyer2.university = self.cu
        self.buyer2.university_email = 'secconcbuyer2@cuchd.in'
        self.buyer2.is_student_verified = True
        self.buyer2.student_verified_at = timezone.now()
        self.buyer2.save()
        record_user_agreements(self.buyer2)

        self.listing = Listing.objects.create(
            seller=self.seller,
            title='Security Audit Laptop Stand',
            description='Desk stand',
            category='Electronics & Gadgets',
            listing_type=Listing.ListingType.SELL,
            price='700.00',
            show_phone_number=True,
        )
        self.sold_listing = Listing.objects.create(
            seller=self.seller,
            title='Already Sold Book',
            description='Book',
            category='Books & Study Materials',
            listing_type=Listing.ListingType.SELL,
            price='200.00',
            status=Listing.Status.SOLD,
        )
        self.conv = Conversation.objects.create(
            buyer=self.buyer1,
            seller=self.seller,
            listing=self.listing,
            listing_title=self.listing.title,
        )

    async def test_ws_origin_rejection_and_atomic_concurrent_ticket_redemption(self):
        import asyncio
        from asgiref.sync import sync_to_async
        from channels.testing import WebsocketCommunicator
        from rest_framework.test import APIClient
        from config.asgi import application

        def get_ticket(u):
            c = APIClient()
            c.force_authenticate(user=u)
            res = c.post('/api/chat/ws-ticket/')
            self.assertEqual(res.status_code, 200)
            return res.json()['ticket']

        # 1. Untrusted WebSocket Origin rejected before handshake accept
        t_origin = await sync_to_async(get_ticket)(self.buyer1)
        comm_evil = WebsocketCommunicator(
            application,
            f'/ws/chat/{self.conv.id}/?ticket={t_origin}',
            headers=[(b'origin', b'https://evil.example')],
        )
        ok_evil, close_evil = await comm_evil.connect()
        self.assertFalse(ok_evil)
        self.assertEqual(close_evil, 4003)

        # 2. Concurrent redemption of the exact same ticket succeeds AT MOST once
        shared_ticket = await sync_to_async(get_ticket)(self.buyer1)
        comm_a = WebsocketCommunicator(
            application,
            f'/ws/chat/{self.conv.id}/?ticket={shared_ticket}',
            headers=[(b'origin', b'http://localhost:5173')],
        )
        comm_b = WebsocketCommunicator(
            application,
            f'/ws/chat/{self.conv.id}/?ticket={shared_ticket}',
            headers=[(b'origin', b'http://localhost:5173')],
        )
        res_a, res_b = await asyncio.gather(comm_a.connect(), comm_b.connect())
        success_count = int(bool(res_a[0])) + int(bool(res_b[0]))
        self.assertEqual(success_count, 1)
        if res_a[0]:
            await comm_a.disconnect()
        if res_b[0]:
            await comm_b.disconnect()

        # 3. Conversation creation rejects SOLD listing & strips external listing_image URL
        def check_chat_create():
            c = APIClient()
            c.force_authenticate(user=self.buyer2)
            sold_res = c.post(
                '/api/chat/conversations/',
                {'listing_id': self.sold_listing.id},
                format='json',
            )
            self.assertEqual(sold_res.status_code, 400)
            ext_res = c.post(
                '/api/chat/conversations/',
                {
                    'listing_id': self.listing.id,
                    'listing_image': 'https://evil-tracker.example/pixel.png',
                },
                format='json',
            )
            self.assertEqual(ext_res.status_code, 201)
            self.assertIsNone(ext_res.json()['listing_image'])

        await sync_to_async(check_chat_create)()

    def test_concurrent_ip_quota_and_deadlock_free_mobile_vs_contact_updates(self):
        from concurrent.futures import ThreadPoolExecutor
        from django.db import connections
        from rest_framework.test import APIClient
        from listings.contact_service import ContactAccessError, ContactRateLimitError, reveal_listing_phone

        # 1. Per-IP quota strictly enforced across TWO concurrent distinct buyers sharing same IP
        with override_settings(CONTACT_REVEAL_MAX_PER_IP_DAY=1, CONTACT_REVEAL_MAX_PER_MINUTE=10):
            def do_reveal(buyer):
                connections.close_all()
                try:
                    reveal_listing_phone(buyer, self.listing.id, client_ip='10.95.0.77')
                    return 'ok'
                except ContactRateLimitError:
                    return 'rate_limited'
                finally:
                    connections.close_all()

            with ThreadPoolExecutor(max_workers=2) as pool:
                outcomes = list(pool.map(do_reveal, [self.buyer1, self.buyer2]))
            self.assertEqual(sorted(outcomes), ['ok', 'rate_limited'])

        # 2. Canonical User -> Listing lock ordering prevents deadlock between mobile update & contact reveal
        def update_mobile(_idx):
            connections.close_all()
            try:
                c = APIClient()
                c.force_authenticate(user=self.seller)
                r = c.patch('/api/accounts/me/', {'mobile_number': '9860000099'}, format='json')
                return r.status_code
            finally:
                connections.close_all()

        def attempt_reveal(_idx):
            connections.close_all()
            try:
                reveal_listing_phone(self.buyer1, self.listing.id, client_ip='10.95.0.88')
                return 'revealed'
            except ContactAccessError as exc:
                return exc.code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=4) as pool:
            f_upd = pool.submit(update_mobile, 0)
            f_rev = pool.submit(attempt_reveal, 1)
            f_upd2 = pool.submit(update_mobile, 2)
            upd_code = f_upd.result(timeout=15)
            rev_code = f_rev.result(timeout=15)
            upd2_code = f_upd2.result(timeout=15)

        self.assertEqual(upd_code, 200)
        self.assertEqual(upd2_code, 200)
        self.assertIn(rev_code, ('revealed', 'contact_not_available'))
        self.listing.refresh_from_db()
        self.assertFalse(self.listing.show_phone_number)
