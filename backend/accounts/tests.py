import smtplib
from unittest.mock import patch

from django.core import mail
from django.test import TestCase, override_settings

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
            message='Your Sasta OLX verification code is 123456.',
            html_message='<p>Your Sasta OLX verification code is <strong>123456</strong>.</p>',
        )
        self.assertEqual(sent_count, 1)
        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertEqual(msg.subject, 'Verify your campus email')
        self.assertEqual(msg.to, ['student@cuchd.in'])
        self.assertIn('Sasta OLX', msg.from_email)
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
            }
            google_res = self.client.post('/api/accounts/google/', {
                'id_token': 'fake-firebase-token',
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
        self.assertEqual(sent_mail.subject, 'Sasta OLX — Verify Your University Email')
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
        self.assertEqual(data['listing_stats'], {'active': 0, 'for_sale': 0, 'for_rent': 0})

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
        self.assertEqual(stats, {'active': 2, 'for_sale': 1, 'for_rent': 1})
        self.assertEqual(stats['active'], stats['for_sale'] + stats['for_rent'])

        # Status transition and deletion update counts live
        s1.status = self.Listing.Status.SOLD
        s1.save(update_fields=['status'])
        self.assertEqual(
            self.client.get(f'/api/accounts/sellers/{self.seller.id}/').json()['listing_stats'],
            {'active': 1, 'for_sale': 0, 'for_rent': 1},
        )
        s1.status = self.Listing.Status.ACTIVE
        s1.save(update_fields=['status'])
        r1.delete()
        self.assertEqual(
            self.client.get(f'/api/accounts/sellers/{self.seller.id}/').json()['listing_stats'],
            {'active': 1, 'for_sale': 1, 'for_rent': 0},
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
