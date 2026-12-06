from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
import re

from listings.models import Listing
from .models import University

User = get_user_model()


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
        )
        read_only_fields = (
            'id',
            'email',
            'date_joined',
            'is_student_verified',
            'student_verified_at',
            'university',
            'university_email',
        )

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

    class Meta:
        model = User
        fields = ('username', 'email', 'mobile_number', 'password', 'confirm_password')

    def validate_email(self, value):
        return value.lower()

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
        return attrs

    def create(self, validated_data):
        validated_data.pop('confirm_password')
        user = User.objects.create_user(
            email=validated_data['email'],
            username=validated_data['username'],
            mobile_number=validated_data['mobile_number'],
            password=validated_data['password']
        )
        return user


class SendOTPSerializer(serializers.Serializer):
    university_id = serializers.IntegerField(min_value=1)
    university_email = serializers.CharField(max_length=254, trim_whitespace=True)


class VerifyOTPSerializer(serializers.Serializer):
    university_email = serializers.CharField(max_length=254, trim_whitespace=True)
    otp = serializers.CharField(max_length=16, trim_whitespace=True)
