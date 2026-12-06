from decimal import Decimal
from rest_framework import serializers
from .models import Request


class RequestSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    requester_username = serializers.CharField(source='user.username', read_only=True)
    requester_verified = serializers.BooleanField(source='user.is_student_verified', read_only=True)

    class Meta:
        model = Request
        fields = (
            'id',
            'user_id',
            'requester_username',
            'requester_verified',
            'title',
            'description',
            'category',
            'min_budget',
            'max_budget',
            'status',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'user_id', 'requester_username', 'requester_verified', 'created_at', 'updated_at')

    def validate_title(self, value):
        cleaned = value.strip() if value else ''
        if not cleaned:
            raise serializers.ValidationError('Title cannot be empty.')
        return cleaned

    def validate_description(self, value):
        cleaned = value.strip() if value else ''
        if not cleaned:
            raise serializers.ValidationError('Description cannot be empty.')
        return cleaned

    def validate_min_budget(self, value):
        if value is not None and value < Decimal('0.00'):
            raise serializers.ValidationError('Minimum budget cannot be negative.')
        return value

    def validate_max_budget(self, value):
        if value is not None and value < Decimal('0.00'):
            raise serializers.ValidationError('Maximum budget cannot be negative.')
        return value

    def validate(self, attrs):
        instance = getattr(self, 'instance', None)
        min_budget = attrs.get('min_budget', instance.min_budget if instance else None)
        max_budget = attrs.get('max_budget', instance.max_budget if instance else None)

        if (
            min_budget is not None
            and max_budget is not None
            and min_budget > max_budget
        ):
            raise serializers.ValidationError({
                'min_budget': 'Minimum budget cannot exceed maximum budget.'
            })

        # New requests always start as OPEN
        if instance is None:
            attrs['status'] = Request.Status.OPEN

        return attrs
