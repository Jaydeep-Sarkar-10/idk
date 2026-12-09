from datetime import timedelta

from rest_framework import status, generics, permissions
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.views import TokenRefreshView
from django.contrib.auth import authenticate, get_user_model
from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from listings.models import Listing
from .agreement_service import (
    get_current_legal_bundle,
    get_user_agreement_status,
    has_valid_inline_agreements,
    record_user_agreements,
)
from .legal_documents import get_current_versions
from .models import StudentVerificationChallenge, University
from .permissions import HasAcceptedCurrentLegalAgreements
from .serializers import (
    LegalAcceptSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    PasswordResetValidateSerializer,
    PublicSellerSerializer,
    SendOTPSerializer,
    SignupSerializer,
    UniversitySerializer,
    UniversitySummarySerializer,
    UserSerializer,
    VerifyOTPSerializer,
    VersionedTokenRefreshSerializer,
    is_seller_publicly_verified,
)
from .password_reset_service import (
    PasswordRecoveryError,
    PasswordRecoveryRateLimitError,
    confirm_password_reset,
    request_password_reset,
    validate_password_reset_token,
)
from .verification_service import (
    OTPRateLimitError,
    VerificationError,
    get_client_ip,
    issue_verification_otp,
    verify_student_otp,
)

User = get_user_model()

def get_tokens_for_user(user):
    refresh = RefreshToken.for_user(user)
    refresh['auth_version'] = user.auth_version
    return {
        'access': str(refresh.access_token),
        'refresh': str(refresh),
    }

def set_jwt_cookies(response, refresh_token):
    # Set the HttpOnly refresh token cookie
    response.set_cookie(
        key='refresh_token',
        value=refresh_token,
        httponly=True,
        secure=not settings.DEBUG,
        samesite='Lax'
    )

class SignupView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = SignupSerializer
    permission_classes = (permissions.AllowAny,)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        
        tokens = get_tokens_for_user(user)
        user_data = UserSerializer(user).data
        
        response = Response({'user': user_data, 'access': tokens['access']}, status=status.HTTP_201_CREATED)
        set_jwt_cookies(response, tokens['refresh'])
        return response


class LoginView(APIView):
    permission_classes = (permissions.AllowAny,)

    def post(self, request, *args, **kwargs):
        identifier = request.data.get('identifier')
        password = request.data.get('password')

        if not identifier or not password:
            return Response({'error': 'Please provide both identifier and password.'}, status=status.HTTP_400_BAD_REQUEST)

        # Allow login by email or mobile number
        user = (
            User.objects.select_related('university')
            .filter(Q(email__iexact=identifier) | Q(mobile_number=identifier))
            .first()
        )

        if user and user.check_password(password):
            if not user.is_active:
                return Response({'error': 'This account is inactive.'}, status=status.HTTP_401_UNAUTHORIZED)
            
            tokens = get_tokens_for_user(user)
            user_data = UserSerializer(user).data
            
            response = Response({'user': user_data, 'access': tokens['access']}, status=status.HTTP_200_OK)
            set_jwt_cookies(response, tokens['refresh'])
            return response
        else:
            return Response({'error': 'Invalid credentials.'}, status=status.HTTP_401_UNAUTHORIZED)


class LogoutView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        try:
            response = Response({"detail": "Successfully logged out."}, status=status.HTTP_200_OK)
            response.delete_cookie('refresh_token')
            return response
        except Exception as e:
            response = Response({"error": "Logout failed."}, status=status.HTTP_400_BAD_REQUEST)
            response.delete_cookie('refresh_token')
            return response


class MeView(generics.RetrieveUpdateAPIView):
    permission_classes = (permissions.IsAuthenticated,)
    serializer_class = UserSerializer

    def get_object(self):
        return User.objects.select_related('university').get(pk=self.request.user.pk)


class CustomTokenRefreshView(TokenRefreshView):
    serializer_class = VersionedTokenRefreshSerializer

    def post(self, request, *args, **kwargs):
        refresh_token = request.COOKIES.get('refresh_token')

        if not refresh_token:
            return Response({"error": "Refresh token not found."}, status=status.HTTP_401_UNAUTHORIZED)

        data = request.data.copy()
        data['refresh'] = refresh_token
        request._full_data = data

        try:
            response = super().post(request, *args, **kwargs)
            if response.status_code == 200:
                new_refresh = response.data.get('refresh')
                if new_refresh:
                    set_jwt_cookies(response, new_refresh)
                    del response.data['refresh']
            return response
        except (TokenError, InvalidToken) as e:
            response = Response({"detail": str(e), "code": "token_not_valid"}, status=status.HTTP_401_UNAUTHORIZED)
            response.delete_cookie('refresh_token')
            return response

from .firebase_admin import verify_firebase_token

class GoogleLoginView(APIView):
    """
    Authenticates a user via a Firebase ID token generated from Google Sign-In.
    """
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        id_token = request.data.get('id_token')
        
        if not id_token:
            return Response({'error': 'id_token is required.'}, status=status.HTTP_400_BAD_REQUEST)
            
        try:
            decoded_token = verify_firebase_token(id_token)
        except ValueError as e:
            return Response({'error': str(e)}, status=status.HTTP_401_UNAUTHORIZED)
            
        firebase_uid = decoded_token.get('uid')
        email = decoded_token.get('email')
        name = decoded_token.get('name', '')
        provider = (decoded_token.get('firebase') or {}).get('sign_in_provider')

        if provider and provider != 'google.com':
            return Response({'error': 'Only Google sign-in provider tokens are accepted.'}, status=status.HTTP_401_UNAUTHORIZED)

        if 'email_verified' in decoded_token and decoded_token.get('email_verified') is not True:
            return Response({'error': 'Google account email must be verified.'}, status=status.HTTP_401_UNAUTHORIZED)

        if not firebase_uid or not email:
            return Response({'error': 'Token does not contain required user information.'}, status=status.HTTP_401_UNAUTHORIZED)

        email = str(email).strip().lower()

        # 1. Try finding by firebase_uid
        user = User.objects.select_related('university').filter(firebase_uid=firebase_uid).first()

        # 2. Try finding by email (require explicitly verified email when linking an existing local account)
        if not user:
            existing_user = User.objects.select_related('university').filter(email__iexact=email).first()
            if existing_user:
                if decoded_token.get('email_verified') is not True:
                    return Response(
                        {'error': 'Verified Google email is required to sign in to this account.'},
                        status=status.HTTP_401_UNAUTHORIZED,
                    )
                existing_user.firebase_uid = firebase_uid
                existing_user.save(update_fields=['firebase_uid'])
                user = existing_user

        # 3. Enforce legal acceptance before creating a new Google-backed account
        if not user:
            agreements_ok, agreement_errors = has_valid_inline_agreements(request.data)
            if not agreements_ok:
                versions = get_current_versions()
                return Response(
                    {
                        'code': 'legal_agreement_required',
                        'requires_agreement': True,
                        'detail': 'Please review and accept the Terms of Service and Privacy Policy to finish creating your account.',
                        'errors': agreement_errors,
                        'terms_version': versions['terms_version'],
                        'privacy_policy_version': versions['privacy_policy_version'],
                    },
                    status=status.HTTP_428_PRECONDITION_REQUIRED,
                )

            base_username = name.replace(' ', '').lower()
            if not base_username:
                base_username = email.split('@')[0]

            username = base_username
            counter = 1
            while User.objects.filter(username=username).exists():
                username = f"{base_username}{counter}"
                counter += 1

            with transaction.atomic():
                user = User.objects.create_user(
                    email=email,
                    username=username,
                    mobile_number=None,
                )
                user.firebase_uid = firebase_uid
                user.set_unusable_password()
                user.save()
                record_user_agreements(user)
            user = User.objects.select_related('university').get(pk=user.pk)

        if not user.is_active:
            return Response({'error': 'This account is inactive.'}, status=status.HTTP_401_UNAUTHORIZED)

        # 4. Generate versioned JWT tokens and response
        tokens = get_tokens_for_user(user)
        user_data = UserSerializer(user).data
        
        response = Response({'user': user_data, 'access': tokens['access']}, status=status.HTTP_200_OK)
        set_jwt_cookies(response, tokens['refresh'])
        return response


def _verification_error_response(exc):
    payload = {
        'error': exc.message,
        'detail': exc.message,
        'code': exc.code,
    }
    if exc.retry_after is not None:
        payload['retry_after'] = exc.retry_after
    response = Response(payload, status=exc.status_code)
    if isinstance(exc, OTPRateLimitError) and exc.retry_after is not None:
        response['Retry-After'] = str(exc.retry_after)
    return response


class UniversityListView(generics.ListAPIView):
    permission_classes = (permissions.AllowAny,)
    serializer_class = UniversitySerializer
    pagination_class = None

    def get_queryset(self):
        return (
            University.objects.filter(is_active=True)
            .prefetch_related('email_domains')
            .order_by('name')
        )


class SendStudentOTPView(APIView):
    permission_classes = (permissions.IsAuthenticated, HasAcceptedCurrentLegalAgreements)

    def post(self, request):
        serializer = SendOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            result = issue_verification_otp(
                user=request.user,
                university_id=serializer.validated_data['university_id'],
                raw_email=serializer.validated_data['university_email'],
                client_ip=get_client_ip(request),
            )
        except VerificationError as exc:
            return _verification_error_response(exc)

        return Response(
            {
                'detail': 'Verification code sent to your university email.',
                'expires_in': result['expires_in'],
                'resend_after': result['resend_after'],
            },
            status=status.HTTP_200_OK,
        )


class VerifyStudentOTPView(APIView):
    permission_classes = (permissions.IsAuthenticated, HasAcceptedCurrentLegalAgreements)

    def post(self, request):
        serializer = VerifyOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            verified_user = verify_student_otp(
                user=request.user,
                raw_email=serializer.validated_data['university_email'],
                raw_otp=serializer.validated_data['otp'],
                client_ip=get_client_ip(request),
            )
        except VerificationError as exc:
            return _verification_error_response(exc)

        verified_user = User.objects.select_related('university').get(pk=verified_user.pk)
        return Response(
            {
                'detail': 'University email verified successfully.',
                'user': UserSerializer(verified_user).data,
            },
            status=status.HTTP_200_OK,
        )


class StudentVerificationStatusView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        user = User.objects.select_related('university').get(pk=request.user.pk)
        now = timezone.now()
        cooldown_seconds = getattr(settings, 'STUDENT_OTP_RESEND_COOLDOWN_SECONDS', 60)

        active_challenge_data = None
        if not user.is_student_verified:
            challenge = (
                StudentVerificationChallenge.objects.select_related('university')
                .filter(
                    user=user,
                    consumed_at__isnull=True,
                    invalidated_at__isnull=True,
                    expires_at__gt=now,
                    delivery_status=StudentVerificationChallenge.DeliveryStatus.SENT,
                )
                .order_by('-created_at')
                .first()
            )
            if challenge and challenge.attempts < challenge.max_attempts:
                resend_at = challenge.created_at + timedelta(seconds=cooldown_seconds)
                active_challenge_data = {
                    'university_id': challenge.university_id,
                    'university_name': challenge.university.name,
                    'university_email': challenge.email,
                    'expires_at': challenge.expires_at,
                    'attempts': challenge.attempts,
                    'max_attempts': challenge.max_attempts,
                    'resend_available_at': resend_at,
                }

        return Response(
            {
                'is_student_verified': user.is_student_verified,
                'student_verified_at': user.student_verified_at,
                'university': (
                    UniversitySummarySerializer(user.university).data
                    if user.university
                    else None
                ),
                'university_email': user.university_email,
                'active_challenge': active_challenge_data,
            },
            status=status.HTTP_200_OK,
        )


class PublicSellerProfileView(APIView):
    """
    Public read-only profile endpoint for eligible sellers:
    - Requires an active account (`is_active=True`).
    - Account must either be a currently verified student of an active university
      (retained even with 0 active listings) OR own at least one ACTIVE listing.
    - Nonexistent, inactive, and non-seller accounts all return uniform HTTP 404.
    - Executes cleanly in 2 bounded SQL queries (User+University + COUNT aggregation).
    """
    permission_classes = (permissions.AllowAny,)

    def get(self, request, seller_id):
        if seller_id < 1 or seller_id > 9223372036854775807:
            raise NotFound('Seller profile is unavailable.')

        seller = (
            User.objects.select_related('university')
            .filter(pk=seller_id, is_active=True)
            .first()
        )
        if not seller:
            raise NotFound('Seller profile is unavailable.')

        stats = Listing.objects.filter(
            seller_id=seller.pk,
            status=Listing.Status.ACTIVE,
        ).aggregate(
            active=Count('id'),
            for_sale=Count('id', filter=Q(listing_type=Listing.ListingType.SELL)),
            for_rent=Count('id', filter=Q(listing_type=Listing.ListingType.RENT)),
        )

        has_active_listings = int(stats.get('active') or 0) > 0
        if not is_seller_publicly_verified(seller) and not has_active_listings:
            raise NotFound('Seller profile is unavailable.')

        serializer = PublicSellerSerializer(seller, context={'listing_stats': stats})
        return Response(serializer.data, status=status.HTTP_200_OK)


def _password_recovery_error_response(exc):
    payload = {'detail': exc.message, 'code': exc.code}
    if exc.field_errors:
        payload.update(exc.field_errors)
    if exc.retry_after is not None:
        payload['retry_after'] = exc.retry_after
    response = Response(payload, status=exc.status_code)
    if isinstance(exc, PasswordRecoveryRateLimitError) and exc.retry_after is not None:
        response['Retry-After'] = str(exc.retry_after)
    response['Cache-Control'] = 'private, no-store'
    response['Pragma'] = 'no-cache'
    return response


class _NoStoreRecoveryMixin:
    def initial(self, request, *args, **kwargs):
        if len(getattr(request, 'body', b'') or b'') > 8192:
            raise ValidationError({'detail': 'Request body exceeds maximum allowed size.'})
        return super().initial(request, *args, **kwargs)

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response['Cache-Control'] = 'private, no-store'
        response['Pragma'] = 'no-cache'
        return response


class PasswordResetRequestView(_NoStoreRecoveryMixin, APIView):
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = request_password_reset(
                raw_email=serializer.validated_data['email'],
                client_ip=get_client_ip(request),
            )
        except PasswordRecoveryError as exc:
            return _password_recovery_error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class PasswordResetValidateView(_NoStoreRecoveryMixin, APIView):
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        serializer = PasswordResetValidateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = validate_password_reset_token(
                raw_uid=serializer.validated_data['uid'],
                raw_token=serializer.validated_data['token'],
                client_ip=get_client_ip(request),
            )
        except PasswordRecoveryError as exc:
            return _password_recovery_error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class PasswordResetConfirmView(_NoStoreRecoveryMixin, APIView):
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = confirm_password_reset(
                raw_uid=serializer.validated_data['uid'],
                raw_token=serializer.validated_data['token'],
                new_password=serializer.validated_data['new_password'],
                confirm_password=serializer.validated_data['confirm_password'],
                client_ip=get_client_ip(request),
            )
        except PasswordRecoveryError as exc:
            return _password_recovery_error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class LegalCurrentView(APIView):
    """
    Public read-only endpoint serving authoritative Terms of Service & Privacy Policy
    versions, effective dates, publication draft status, contact metadata, and section text.
    """
    permission_classes = (permissions.AllowAny,)

    def get(self, request):
        include_sections = request.query_params.get('include_sections', 'true').strip().lower() not in ('0', 'false', 'no')
        bundle = get_current_legal_bundle(include_sections=include_sections)
        response = Response(bundle, status=status.HTTP_200_OK)
        response['Cache-Control'] = 'no-cache'
        return response


class LegalStatusView(APIView):
    """
    Authenticated endpoint returning only the requesting user's versioned legal agreement status.
    """
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        if not request.user.is_active:
            return Response({'error': 'This account is inactive.'}, status=status.HTTP_403_FORBIDDEN)
        status_payload = get_user_agreement_status(request.user)
        response = Response(status_payload, status=status.HTTP_200_OK)
        response['Cache-Control'] = 'private, no-store'
        response['Pragma'] = 'no-cache'
        return response


class LegalAcceptView(APIView):
    """
    Authenticated endpoint recording explicit Terms acceptance and Privacy Policy acknowledgment
    for the current published document versions using server-side timestamps.
    """
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        if not request.user.is_active:
            return Response({'error': 'This account is inactive.'}, status=status.HTTP_403_FORBIDDEN)
        serializer = LegalAcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        agreement_status = record_user_agreements(request.user)
        fresh_user = User.objects.select_related('university').get(pk=request.user.pk)
        response = Response(
            {
                'detail': 'Legal agreements recorded successfully.',
                'status': agreement_status,
                'user': UserSerializer(fresh_user).data,
            },
            status=status.HTTP_200_OK,
        )
        response['Cache-Control'] = 'private, no-store'
        response['Pragma'] = 'no-cache'
        return response
