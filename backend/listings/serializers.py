from decimal import Decimal
import logging
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers
from notifications.services import dispatch_wishlist_listing_update_notifications
from .contact_service import is_listing_phone_contact_available, is_valid_mobile_number
from .image_service import (
    ImageValidationError,
    delete_stored_image,
    schedule_image_cleanup_after_commit,
    validate_and_process_listing_image,
    validate_single_image_request,
)
from .models import Listing, Wishlist
from .wishlist_service import is_listing_publicly_available

logger = logging.getLogger(__name__)
User = get_user_model()


class ListingSerializer(serializers.ModelSerializer):
    seller_id = serializers.IntegerField(source='seller.id', read_only=True)
    seller_username = serializers.CharField(source='seller.username', read_only=True)
    seller_verified = serializers.SerializerMethodField()
    seller_university = serializers.SerializerMethodField()
    condition_display = serializers.CharField(source='get_condition_display', read_only=True)
    phone_contact_available = serializers.SerializerMethodField()
    image = serializers.FileField(write_only=True, required=False, allow_null=True)
    remove_image = serializers.BooleanField(write_only=True, required=False, default=False)
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Listing
        fields = (
            'id',
            'seller_id',
            'seller_username',
            'seller_verified',
            'seller_university',
            'title',
            'description',
            'category',
            'condition',
            'condition_display',
            'pickup_location',
            'listing_type',
            'price',
            'rental_price',
            'security_deposit',
            'status',
            'show_phone_number',
            'phone_contact_available',
            'image',
            'remove_image',
            'image_url',
            'created_at',
            'updated_at',
        )
        read_only_fields = (
            'id',
            'seller_id',
            'seller_username',
            'seller_verified',
            'seller_university',
            'condition_display',
            'phone_contact_available',
            'image_url',
            'created_at',
            'updated_at',
        )

    def get_seller_verified(self, obj):
        seller = getattr(obj, 'seller', None)
        if not seller or not seller.is_active or not seller.is_student_verified:
            return False
        uni = getattr(seller, 'university', None)
        return bool(uni and uni.is_active)

    def get_seller_university(self, obj):
        seller = getattr(obj, 'seller', None)
        if not seller or not seller.is_active or not seller.is_student_verified:
            return None
        uni = getattr(seller, 'university', None)
        if not uni or not uni.is_active:
            return None
        return uni.name

    def get_phone_contact_available(self, obj):
        request = self.context.get('request')
        viewer = request.user if request else None
        return is_listing_phone_contact_available(obj, viewer=viewer)

    def get_image_url(self, obj):
        if not obj.image:
            return None
        url = obj.image.url
        request = self.context.get('request')
        return request.build_absolute_uri(url) if request else url

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        is_owner = bool(
            request and request.user.is_authenticated and request.user.id == instance.seller_id
        )
        if not is_owner:
            data.pop('show_phone_number', None)
        return data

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

    def validate_pickup_location(self, value):
        return value.strip() if value else ''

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

        effective_status = attrs.get('status', instance.status if instance else Listing.Status.ACTIVE)
        if listing_type == Listing.ListingType.SELL and effective_status == Listing.Status.RENTED:
            raise serializers.ValidationError({'status': 'SELL listings cannot be marked as RENTED.'})
        if listing_type == Listing.ListingType.RENT and effective_status == Listing.Status.SOLD:
            raise serializers.ValidationError({'status': 'RENT listings cannot be marked as SOLD.'})

        request = self.context.get('request')
        if attrs.get('show_phone_number') is True:
            acting_user = request.user if request and request.user.is_authenticated else None
            if acting_user is None and instance is not None:
                acting_user = instance.seller
            if acting_user is not None:
                fresh_user = (
                    User.objects.select_related('university')
                    .filter(pk=acting_user.pk)
                    .first()
                )
                if (
                    not fresh_user
                    or not fresh_user.is_active
                    or not fresh_user.is_student_verified
                    or not fresh_user.university_id
                    or not fresh_user.university.is_active
                ):
                    raise serializers.ValidationError({
                        'show_phone_number': 'Please verify your university email before enabling direct phone contact.'
                    })
                if not is_valid_mobile_number(fresh_user.mobile_number):
                    raise serializers.ValidationError({
                        'show_phone_number': 'Add a mobile number to your profile to enable direct phone contact.'
                    })

        try:
            validate_single_image_request(request)
        except ImageValidationError as exc:
            raise serializers.ValidationError({'image': exc.message})

        remove_image = bool(attrs.get('remove_image'))
        has_image_key = 'image' in attrs
        raw_image = attrs.get('image')

        if remove_image and has_image_key and raw_image is not None:
            raise serializers.ValidationError({
                'image': 'Cannot upload a new image and remove the existing image in the same request.'
            })

        if has_image_key and raw_image is not None:
            try:
                attrs['image'] = validate_and_process_listing_image(raw_image)
            except ImageValidationError as exc:
                raise serializers.ValidationError({'image': exc.message})

        return attrs

    def create(self, validated_data):
        validated_data.pop('remove_image', None)
        processed_image = validated_data.pop('image', None)
        listing = Listing(**validated_data)
        saved_image_name = None
        storage = listing.image.storage

        try:
            with transaction.atomic():
                if processed_image is not None:
                    listing.image.save(processed_image.name, processed_image, save=False)
                    saved_image_name = listing.image.name
                listing.save()
        except DjangoValidationError as exc:
            if saved_image_name:
                delete_stored_image(storage, saved_image_name)
            raise serializers.ValidationError(exc.message_dict if hasattr(exc, 'message_dict') else exc.messages)
        except Exception:
            if saved_image_name:
                delete_stored_image(storage, saved_image_name)
            raise

        return listing

    def update(self, instance, validated_data):
        remove_image = bool(validated_data.pop('remove_image', False))
        has_image_key = 'image' in validated_data
        processed_image = validated_data.pop('image', None)
        wants_remove = remove_image or (has_image_key and processed_image is None)

        new_saved_name = None
        old_name = None
        storage = instance.image.storage

        try:
            with transaction.atomic():
                # Lock User before Listing (canonical User -> Listing order) when validating consent
                if validated_data.get('show_phone_number') is True:
                    locked_seller = User.objects.select_for_update().get(pk=instance.seller_id)
                    if (
                        not locked_seller.is_active
                        or not locked_seller.is_student_verified
                        or not locked_seller.university_id
                        or not locked_seller.university.is_active
                    ):
                        raise serializers.ValidationError({
                            'show_phone_number': 'Please verify your university email before enabling direct phone contact.'
                        })
                    if not is_valid_mobile_number(locked_seller.mobile_number):
                        raise serializers.ValidationError({
                            'show_phone_number': 'Add a mobile number to your profile to enable direct phone contact.'
                        })

                locked = Listing.objects.select_for_update().get(pk=instance.pk)
                old_name = locked.image.name if locked.image else None
                storage = locked.image.storage

                # Capture actual persisted prior state under row lock before applying validated updates
                old_status = locked.status
                old_listing_type = locked.listing_type
                old_price = locked.price
                old_rental_price = locked.rental_price

                for attr, val in validated_data.items():
                    setattr(locked, attr, val)

                if processed_image is not None:
                    locked.image.save(processed_image.name, processed_image, save=False)
                    new_saved_name = locked.image.name
                elif wants_remove:
                    locked.image = None

                locked.save()

                if (processed_image is not None or wants_remove) and old_name and old_name != new_saved_name:
                    schedule_image_cleanup_after_commit(storage, old_name)

                listing_pk = locked.pk
                new_status = locked.status
                new_listing_type = locked.listing_type
                new_price = locked.price
                new_rental_price = locked.rental_price
                version_token = f'{locked.updated_at.timestamp():.6f}'

                def _dispatch_notifications():
                    try:
                        dispatch_wishlist_listing_update_notifications(
                            listing_id=listing_pk,
                            old_status=old_status,
                            new_status=new_status,
                            old_listing_type=old_listing_type,
                            new_listing_type=new_listing_type,
                            old_price=old_price,
                            new_price=new_price,
                            old_rental_price=old_rental_price,
                            new_rental_price=new_rental_price,
                            version_token=version_token,
                        )
                    except Exception:
                        logger.exception(
                            'Failed to dispatch Wishlist notifications for listing %s',
                            listing_pk,
                        )

                transaction.on_commit(_dispatch_notifications)

                return locked
        except DjangoValidationError as exc:
            if new_saved_name and new_saved_name != old_name:
                delete_stored_image(storage, new_saved_name)
            raise serializers.ValidationError(exc.message_dict if hasattr(exc, 'message_dict') else exc.messages)
        except Exception:
            if new_saved_name and new_saved_name != old_name:
                delete_stored_image(storage, new_saved_name)
            raise


class WishlistItemSerializer(serializers.ModelSerializer):
    """
    Dedicated serializer for Wishlist items.
    Reflects live listing fields when active/accessible, and redacts private details
    (price, photo, and inactive/suspended titles) when unavailable.
    Never exposes seller personal contact details.
    """
    listing_id = serializers.IntegerField(source='listing.id', read_only=True)
    saved_at = serializers.DateTimeField(source='created_at', read_only=True)
    title = serializers.SerializerMethodField()
    category = serializers.SerializerMethodField()
    condition = serializers.SerializerMethodField()
    condition_display = serializers.SerializerMethodField()
    pickup_location = serializers.SerializerMethodField()
    listing_type = serializers.CharField(source='listing.listing_type', read_only=True)
    price = serializers.SerializerMethodField()
    rental_price = serializers.SerializerMethodField()
    image_url = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()
    is_available = serializers.SerializerMethodField()

    class Meta:
        model = Wishlist
        fields = (
            'id',
            'listing_id',
            'title',
            'category',
            'condition',
            'condition_display',
            'pickup_location',
            'listing_type',
            'price',
            'rental_price',
            'image_url',
            'status',
            'is_available',
            'saved_at',
        )
        read_only_fields = fields

    def _is_available(self, obj):
        return is_listing_publicly_available(obj.listing)

    def _is_restricted_inactive(self, obj):
        listing = obj.listing
        seller = getattr(listing, 'seller', None)
        if not seller or not seller.is_active:
            return True
        return listing.status == Listing.Status.INACTIVE

    def get_is_available(self, obj):
        return self._is_available(obj)

    def get_status(self, obj):
        listing = obj.listing
        seller = getattr(listing, 'seller', None)
        if not seller or not seller.is_active:
            return Listing.Status.INACTIVE
        return listing.status

    def get_title(self, obj):
        if self._is_restricted_inactive(obj):
            return 'Unavailable Listing'
        return obj.listing.title

    def get_category(self, obj):
        if self._is_restricted_inactive(obj):
            return None
        return obj.listing.category

    def get_condition(self, obj):
        if self._is_restricted_inactive(obj):
            return None
        return obj.listing.condition

    def get_condition_display(self, obj):
        if self._is_restricted_inactive(obj):
            return None
        return obj.listing.get_condition_display()

    def get_pickup_location(self, obj):
        if self._is_restricted_inactive(obj):
            return None
        return obj.listing.pickup_location

    def get_price(self, obj):
        if not self._is_available(obj) or obj.listing.price is None:
            return None
        return f"{obj.listing.price:.2f}"

    def get_rental_price(self, obj):
        if not self._is_available(obj) or obj.listing.rental_price is None:
            return None
        return f"{obj.listing.rental_price:.2f}"

    def get_image_url(self, obj):
        if not self._is_available(obj) or not obj.listing.image:
            return None
        url = obj.listing.image.url
        request = self.context.get('request')
        return request.build_absolute_uri(url) if request else url
