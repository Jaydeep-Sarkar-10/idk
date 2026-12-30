from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.db.models import Q
from listings.models import Listing
from campus_requests.models import Request as CampusRequest
from .models import Conversation, Message
from .presence import is_user_online

User = get_user_model()


class ChatUserSerializer(serializers.ModelSerializer):
    """
    Safe public user summary for chat interfaces.
    Never exposes sensitive info such as phone number or email.
    """
    is_online = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'username', 'is_student_verified', 'is_online')

    def get_is_online(self, obj):
        return is_user_online(obj.id)


class MessageSerializer(serializers.ModelSerializer):
    sender_id = serializers.IntegerField(source='sender.id', read_only=True)
    sender_username = serializers.CharField(source='sender.username', read_only=True)

    class Meta:
        model = Message
        fields = ('id', 'conversation', 'sender_id', 'sender_username', 'content', 'is_read', 'created_at')
        read_only_fields = ('id', 'conversation', 'sender_id', 'sender_username', 'is_read', 'created_at')

    def validate_content(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError("Message content cannot be empty.")
        if len(value) > 2000:
            raise serializers.ValidationError("Message content cannot exceed 2000 characters.")
        return value.strip()


class ConversationListSerializer(serializers.ModelSerializer):
    other_user = serializers.SerializerMethodField()
    listing_id = serializers.IntegerField(read_only=True, allow_null=True)
    listing_title = serializers.SerializerMethodField()
    listing_image = serializers.SerializerMethodField()
    listing_status = serializers.SerializerMethodField()
    request_id = serializers.IntegerField(read_only=True, allow_null=True)
    request_title = serializers.SerializerMethodField()
    request_status = serializers.SerializerMethodField()
    latest_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = (
            'id',
            'other_user',
            'listing_id',
            'listing_title',
            'listing_image',
            'listing_status',
            'request_id',
            'request_title',
            'request_status',
            'latest_message',
            'unread_count',
            'created_at',
            'updated_at',
        )

    def get_other_user(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return None
        other = obj.get_other_user(request.user)
        if other:
            return ChatUserSerializer(other).data
        return None

    def get_listing_title(self, obj):
        if obj.listing_id and obj.listing:
            return obj.listing.title
        if obj.request_id:
            return None
        return obj.listing_title

    def get_listing_image(self, obj):
        if obj.listing_id and obj.listing:
            if obj.listing.image:
                request = self.context.get('request')
                url = obj.listing.image.url
                return request.build_absolute_uri(url) if request else url
            return None
        if obj.request_id:
            return None
        return obj.listing_image or None

    def get_listing_status(self, obj):
        if obj.listing_id and obj.listing:
            return obj.listing.status
        return None

    def get_request_title(self, obj):
        if obj.request_id and obj.request:
            return obj.request.title
        return None

    def get_request_status(self, obj):
        if obj.request_id and obj.request:
            return obj.request.status
        return None

    def get_latest_message(self, obj):
        latest = obj.messages.order_by('-created_at').first()
        if latest:
            return MessageSerializer(latest).data
        return None

    def get_unread_count(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return 0
        return obj.messages.filter(is_read=False).exclude(sender=request.user).count()


class CreateConversationSerializer(serializers.Serializer):
    other_user_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    listing_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    request_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    listing_title = serializers.CharField(required=False, allow_blank=True, allow_null=True, max_length=255, default='')
    listing_image = serializers.URLField(required=False, allow_blank=True, allow_null=True, max_length=500, default='')

    def validate(self, attrs):
        request = self.context.get('request')
        current_user = request.user
        other_user_id = attrs.get('other_user_id')
        listing_id = attrs.get('listing_id')
        request_id = attrs.get('request_id')

        if listing_id is not None and request_id is not None:
            raise serializers.ValidationError(
                'A conversation cannot be associated with both a listing and a request simultaneously.'
            )

        if listing_id is not None:
            try:
                listing = Listing.objects.select_related('seller', 'seller__university').get(id=listing_id)
            except Listing.DoesNotExist:
                raise serializers.ValidationError({'listing_id': 'The specified listing does not exist.'})

            if not listing.seller.is_active:
                raise serializers.ValidationError({'listing_id': 'The seller of this listing is inactive.'})

            if not listing.seller.is_student_verified or not listing.seller.university_id or not listing.seller.university.is_active:
                raise serializers.ValidationError({'listing_id': 'The seller has not verified their university email.'})

            if other_user_id is not None and other_user_id != listing.seller_id:
                raise serializers.ValidationError({'other_user_id': 'other_user_id must match the listing seller.'})

            if current_user.id == listing.seller_id:
                raise serializers.ValidationError({'other_user_id': 'You cannot start a conversation with yourself.'})

            attrs['_listing'] = listing
            attrs['_request'] = None
            attrs['_other_user'] = listing.seller

        elif request_id is not None:
            try:
                campus_req = CampusRequest.objects.select_related('user', 'user__university').get(id=request_id)
            except CampusRequest.DoesNotExist:
                raise serializers.ValidationError({'request_id': 'The specified request does not exist.'})

            if not campus_req.user.is_active:
                raise serializers.ValidationError({'request_id': 'The requester account is inactive.'})

            if not campus_req.user.is_student_verified or not campus_req.user.university_id or not campus_req.user.university.is_active:
                raise serializers.ValidationError({'request_id': 'The requester has not verified their university email.'})

            if other_user_id is not None and other_user_id != campus_req.user_id:
                raise serializers.ValidationError({'other_user_id': 'other_user_id must match the request owner.'})

            if current_user.id == campus_req.user_id:
                raise serializers.ValidationError({'other_user_id': 'You cannot start a conversation with yourself.'})

            attrs['_listing'] = None
            attrs['_request'] = campus_req
            attrs['_other_user'] = campus_req.user

        else:
            if other_user_id is None:
                raise serializers.ValidationError({'other_user_id': 'other_user_id is required when listing_id and request_id are omitted.'})

            if current_user.id == other_user_id:
                raise serializers.ValidationError({'other_user_id': 'You cannot start a conversation with yourself.'})

            try:
                other_user = User.objects.select_related('university').get(id=other_user_id, is_active=True)
            except User.DoesNotExist:
                raise serializers.ValidationError({'other_user_id': 'The selected user does not exist or is inactive.'})

            if not other_user.is_student_verified or not other_user.university_id or not other_user.university.is_active:
                raise serializers.ValidationError({'other_user_id': 'The selected user has not verified their university email.'})

            attrs['_listing'] = None
            attrs['_request'] = None
            attrs['_other_user'] = other_user

        return attrs

    def create(self, validated_data):
        request = self.context['request']
        current_user = request.user
        listing = validated_data['_listing']
        campus_req = validated_data['_request']
        other_user = validated_data['_other_user']

        if listing is not None:
            existing = Conversation.objects.filter(
                buyer=current_user,
                seller=listing.seller,
                listing=listing
            ).first()

            server_listing_image = listing.image.url if listing.image else ''

            if existing:
                update_fields = []
                if listing.title and existing.listing_title != listing.title:
                    existing.listing_title = listing.title
                    update_fields.append('listing_title')
                if server_listing_image and existing.listing_image != server_listing_image:
                    existing.listing_image = server_listing_image
                    update_fields.append('listing_image')
                if update_fields:
                    existing.save(update_fields=update_fields)
                return existing

            if listing.status != Listing.Status.ACTIVE:
                raise serializers.ValidationError({
                    'listing_id': 'Cannot start a new conversation for an unavailable listing.'
                })

            return Conversation.objects.create(
                buyer=current_user,
                seller=listing.seller,
                listing=listing,
                request=None,
                listing_title=listing.title,
                listing_image=server_listing_image
            )

        if campus_req is not None:
            existing = Conversation.objects.filter(
                buyer=campus_req.user,
                seller=current_user,
                request=campus_req
            ).first()

            if existing:
                return existing

            if campus_req.status != CampusRequest.Status.OPEN:
                raise serializers.ValidationError({
                    'request_id': 'Cannot start a new conversation for a closed or fulfilled campus request.'
                })

            return Conversation.objects.create(
                buyer=campus_req.user,
                seller=current_user,
                listing=None,
                request=campus_req,
                listing_title=campus_req.title,
                listing_image=''
            )

        # Generic conversation without a listing or request (never stores arbitrary external image URLs)
        existing = Conversation.objects.filter(
            Q(buyer=current_user, seller=other_user) | Q(buyer=other_user, seller=current_user),
            listing__isnull=True,
            request__isnull=True
        ).first()

        listing_title = validated_data.get('listing_title') or ''
        if existing:
            if listing_title and not existing.listing_title:
                existing.listing_title = listing_title
                existing.save(update_fields=['listing_title'])
            return existing

        return Conversation.objects.create(
            buyer=current_user,
            seller=other_user,
            listing=None,
            request=None,
            listing_title=listing_title,
            listing_image=''
        )
