from decimal import Decimal
from rest_framework import serializers
from .models import Listing


class ListingSerializer(serializers.ModelSerializer):
    seller_id = serializers.IntegerField(source='seller.id', read_only=True)
    seller_username = serializers.CharField(source='seller.username', read_only=True)
    seller_verified = serializers.BooleanField(source='seller.is_student_verified', read_only=True)

    class Meta:
        model = Listing
        fields = (
            'id',
            'seller_id',
            'seller_username',
            'seller_verified',
            'title',
            'description',
            'category',
            'listing_type',
            'price',
            'rental_price',
            'security_deposit',
            'status',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'seller_id', 'seller_username', 'seller_verified', 'created_at', 'updated_at')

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

    def validate_category(self, value):
        cleaned = value.strip() if value else ''
        if not cleaned:
            raise serializers.ValidationError('Category cannot be empty.')
        return cleaned

    def validate(self, attrs):
        instance = getattr(self, 'instance', None)
        listing_type = attrs.get('listing_type', instance.listing_type if instance else None)

        if listing_type == Listing.ListingType.SELL:
            price = attrs.get('price', instance.price if instance and instance.listing_type == Listing.ListingType.SELL else None)
            if price is None:
                raise serializers.ValidationError({'price': 'Selling price is required for SELL listings.'})
            if price <= Decimal('0.00'):
                raise serializers.ValidationError({'price': 'Selling price must be greater than zero and cannot be negative.'})
            attrs['rental_price'] = None
            attrs['security_deposit'] = None

        elif listing_type == Listing.ListingType.RENT:
            rental_price = attrs.get(
                'rental_price',
                instance.rental_price if instance and instance.listing_type == Listing.ListingType.RENT else None
            )
            security_deposit = attrs.get(
                'security_deposit',
                instance.security_deposit if instance and instance.listing_type == Listing.ListingType.RENT else None
            )

            errors = {}
            if rental_price is None:
                errors['rental_price'] = 'Daily rental price is required for RENT listings.'
            elif rental_price <= Decimal('0.00'):
                errors['rental_price'] = 'Rental price must be greater than zero and cannot be negative.'

            if security_deposit is None:
                errors['security_deposit'] = 'Security deposit is required for RENT listings.'
            elif security_deposit < Decimal('0.00'):
                errors['security_deposit'] = 'Security deposit cannot be negative.'

            if errors:
                raise serializers.ValidationError(errors)

            attrs['price'] = None
        else:
            raise serializers.ValidationError({'listing_type': 'Listing type must be SELL or RENT.'})

        return attrs
