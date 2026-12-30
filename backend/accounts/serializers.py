from rest_framework import serializers
from rest_framework_simplejwt.exceptions import InvalidToken
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import IntegrityError, transaction
from django.utils import timezone
import re

from listings.models import Listing
from .agreement_service import (
    get_user_agreement_status,
    record_user_agreements,
    validate_agreement_payload,
)
from .models import University

User = get_user_model()


def is_seller_publicly_verified(user):
    """
    Shared rule determining whether a user qualifies for a valid public verification badge.
    Requires active account, is_student_verified=True, and an active University.
    """
    if not user or not user.is_active or not user.is_student_verified:
        return False
    uni = getattr(user, 'university', None)
    return bool(uni and uni.is_active)


class PublicUniversitySerializer(serializers.ModelSerializer):
    class Meta:
        model = University
        fields = ('name',)
        read_only_fields = fields


class PublicSellerSerializer(serializers.ModelSerializer):
    """
    Strictly allowlisted public seller profile serializer.
    Never exposes emails, mobile numbers, Firebase UID, timestamps beyond member_since, or staff flags.
    """
    is_student_verified = serializers.SerializerMethodField()
    university = serializers.SerializerMethodField()
    member_since = serializers.SerializerMethodField()
    listing_stats = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'is_student_verified',
            'university',
            'member_since',
            'listing_stats',
        )
        read_only_fields = fields

    def get_is_student_verified(self, obj):
        return is_seller_publicly_verified(obj)

    def get_university(self, obj):
        if not is_seller_publicly_verified(obj):
            return None
        return PublicUniversitySerializer(obj.university).data

    def get_member_since(self, obj):
        if not obj.date_joined:
            return None
        return timezone.localtime(obj.date_joined).strftime('%Y-%m')

    def get_listing_stats(self, obj):
        stats = self.context.get('listing_stats') or {}
        active = int(stats.get('active') or 0)
        for_sale = int(stats.get('for_sale') or 0)
        for_rent = int(stats.get('for_rent') or 0)
        sold = int(stats.get('sold') or 0)
        return {
            'active': active,
            'for_sale': for_sale,
            'for_rent': for_rent,
            'sold': sold,
        }


class UniversitySummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = University
        fields = ('id', 'name', 'slug', 'city', 'state')
        read_only_fields = fields


class UniversitySerializer(serializers.ModelSerializer):
    allowed_domains = serializers.SerializerMethodField()

    class Meta:
        model = University
        fields = ('id', 'name', 'slug', 'city', 'state', 'allowed_domains')
        read_only_fields = fields

    def get_allowed_domains(self, obj):
        return [d.domain for d in obj.email_domains.all() if d.is_active]


class UserSerializer(serializers.ModelSerializer):
    university = UniversitySummarySerializer(read_only=True)
    has_public_seller_profile = serializers.SerializerMethodField()
    agreement_status = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'mobile_number',
            'date_joined',
            'is_student_verified',
            'student_verified_at',
            'university',
            'university_email',
            'has_public_seller_profile',
            'agreement_status',
        )
        read_only_fields = (
            'id',
            'email',
            'date_joined',
            'is_student_verified',
            'student_verified_at',
            'university',
            'university_email',
            'has_public_seller_profile',
            'agreement_status',
        )

    def get_has_public_seller_profile(self, obj):
        if is_seller_publicly_verified(obj):
            return True
        return Listing.objects.filter(seller_id=obj.pk, status=Listing.Status.ACTIVE).exists()

    def get_agreement_status(self, obj):
        return get_user_agreement_status(obj)

    def to_internal_value(self, data):
        if isinstance(data, dict) and data.get('mobile_number') == '':
            data = data.copy()
            data['mobile_number'] = None
        return super().to_internal_value(data)

    def validate_mobile_number(self, value):
        if value is None or value == '':
            return None
        cleaned = re.sub(r'\D', '', value)
        if len(cleaned) == 12 and cleaned.startswith('91'):
            cleaned = cleaned[2:]
        if len(cleaned) != 10:
            raise serializers.ValidationError("Invalid Indian mobile number format.")
        return cleaned

    def update(self, instance, validated_data):
        with transaction.atomic():
            locked_user = User.objects.select_for_update().get(pk=instance.pk)
            old_mobile = locked_user.mobile_number or None
            has_mobile_change = (
                'mobile_number' in validated_data
                and (validated_data['mobile_number'] or None) != old_mobile
            )

            for attr, val in validated_data.items():
                setattr(locked_user, attr, val)
            locked_user.save()

            if has_mobile_change:
                Listing.objects.filter(
                    seller_id=locked_user.pk,
                    show_phone_number=True,
                ).update(show_phone_number=False)

        return User.objects.select_related('university').get(pk=instance.pk)

class SignupSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=True, validators=[validate_password])
    confirm_password = serializers.CharField(write_only=True, required=True)
    accept_terms = serializers.BooleanField(write_only=True, required=True)
    acknowledge_privacy = serializers.BooleanField(write_only=True, required=True)
    terms_version = serializers.CharField(write_only=True, required=True, trim_whitespace=True)
    privacy_policy_version = serializers.CharField(write_only=True, required=True, trim_whitespace=True)

    class Meta:
        model = User
        fields = (
            'username',
            'email',
            'mobile_number',
            'password',
            'confirm_password',
            'accept_terms',
            'acknowledge_privacy',
            'terms_version',
            'privacy_policy_version',
        )

    def validate_email(self, value):
        cleaned = (value or '').strip().lower()
        if User.objects.filter(email__iexact=cleaned).exists():
            raise serializers.ValidationError('An account with this email address already exists.')
        return cleaned

    def validate_mobile_number(self, value):
        # Allow +91 and 10 digits, or just 10 digits
        cleaned = re.sub(r'\D', '', value)
        if len(cleaned) == 12 and cleaned.startswith('91'):
            cleaned = cleaned[2:]
        if len(cleaned) != 10:
            raise serializers.ValidationError("Invalid Indian mobile number format.")
        return cleaned

    def validate_username(self, value):
        if not re.match(r'^[\w.@+-]+$', value):
            raise serializers.ValidationError("Enter a valid username. This value may contain only letters, numbers, and @/./+/-/_ characters.")
        return value

    def validate(self, attrs):
        if attrs['password'] != attrs['confirm_password']:
            raise serializers.ValidationError({"confirm_password": "Password fields didn't match."})
        validate_agreement_payload(attrs, enforce_all=True)
        return attrs

    def create(self, validated_data):
        validated_data.pop('confirm_password')
        validated_data.pop('accept_terms', None)
        validated_data.pop('acknowledge_privacy', None)
        validated_data.pop('terms_version', None)
        validated_data.pop('privacy_policy_version', None)

        try:
            with transaction.atomic():
                user = User.objects.create_user(
                    email=validated_data['email'],
                    username=validated_data['username'],
                    mobile_number=validated_data['mobile_number'],
                    password=validated_data['password']
                )
                record_user_agreements(user)
            return user
        except IntegrityError:
            raise serializers.ValidationError({
                'detail': 'An account with that email, username, or mobile number already exists.'
            })


class LegalAcceptSerializer(serializers.Serializer):
    accept_terms = serializers.BooleanField(required=True)
    acknowledge_privacy = serializers.BooleanField(required=True)
    terms_version = serializers.CharField(max_length=32, trim_whitespace=True)
    privacy_policy_version = serializers.CharField(max_length=32, trim_whitespace=True)

    def validate(self, attrs):
        validate_agreement_payload(attrs, enforce_all=True)
        return attrs


class SendOTPSerializer(serializers.Serializer):
    university_id = serializers.IntegerField(min_value=1)
    university_email = serializers.CharField(max_length=254, trim_whitespace=True)


class VerifyOTPSerializer(serializers.Serializer):
    university_email = serializers.CharField(max_length=254, trim_whitespace=True)
    otp = serializers.CharField(max_length=16, trim_whitespace=True)


class VersionedTokenRefreshSerializer(TokenRefreshSerializer):
    """
    Validates refresh tokens against the user's locked database `auth_version`
    to reject invalidated sessions and prevent concurrent refresh races during reset.
    """

    def validate(self, attrs):
        refresh = self.token_class(attrs['refresh'])
        user_id = refresh.get(api_settings.USER_ID_CLAIM)
        token_version = refresh.get('auth_version')
        effective_version = 1 if token_version is None else token_version

        with transaction.atomic():
            user = User.objects.select_for_update().filter(pk=user_id, is_active=True).first()
            if not user or effective_version != user.auth_version:
                raise InvalidToken('Session has been invalidated. Please log in again.')

            data = super().validate(attrs)
            if 'refresh' in data:
                rotated = RefreshToken(data['refresh'])
                rotated['auth_version'] = user.auth_version
                access = rotated.access_token
                access['auth_version'] = user.auth_version
                data['refresh'] = str(rotated)
                data['access'] = str(access)
            elif 'access' in data:
                new_access = refresh.access_token
                new_access['auth_version'] = user.auth_version
                data['access'] = str(new_access)

        return data


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254, trim_whitespace=True)


class PasswordResetValidateSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=128, trim_whitespace=True)
    token = serializers.CharField(max_length=256, trim_whitespace=True)


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=128, trim_whitespace=True)
    token = serializers.CharField(max_length=256, trim_whitespace=True)
    new_password = serializers.CharField(max_length=256, trim_whitespace=False, write_only=True)
    confirm_password = serializers.CharField(max_length=256, trim_whitespace=False, write_only=True)
