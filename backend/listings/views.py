from decimal import Decimal, InvalidOperation
from django.db import transaction
from django.db.models import Q
from django.db.models.functions import Coalesce
from rest_framework import generics, permissions, status
from rest_framework.exceptions import ValidationError, NotFound
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from accounts.permissions import HasAcceptedCurrentLegalAgreements, IsVerifiedStudent
from accounts.verification_service import get_client_ip
from .contact_service import ContactAccessError, ContactRateLimitError, reveal_listing_phone
from .image_service import (
    ImageRateLimitError,
    ImageValidationError,
    mark_image_upload_accepted,
    reserve_image_upload_attempt,
    schedule_image_cleanup_after_commit,
    validate_single_image_request,
)
from .models import Listing, Wishlist
from .serializers import ListingSerializer, WishlistItemSerializer
from .permissions import IsActiveAuthenticatedUser, IsSellerOrReadOnly
from .wishlist_service import (
    WishlistError,
    remove_listing_from_wishlist,
    save_listing_to_wishlist,
)


class ListingPagination(PageNumberPagination):
    """
    Bounded server-side page-number pagination for public Marketplace listings.
    - Default page_size: 12
    - Accepted range: 1..50 (values > 50 are clamped to 50; malformed, zero, or negative values raise 400)
    """
    page_size = 12
    page_size_query_param = 'page_size'
    max_page_size = 50

    def get_page_size(self, request):
        if not self.page_size_query_param:
            return self.page_size

        raw_value = request.query_params.get(self.page_size_query_param)
        if raw_value is None or not raw_value.strip():
            return self.page_size

        try:
            parsed = int(raw_value.strip())
        except (TypeError, ValueError):
            raise ValidationError({'page_size': 'Page size must be a positive integer.'})

        if parsed < 1:
            raise ValidationError({'page_size': 'Page size must be at least 1.'})

        return min(parsed, self.max_page_size)


class ListingCreateThrottle(UserRateThrottle):
    scope = 'listing_create'


class ListingListCreateView(generics.ListCreateAPIView):
    serializer_class = ListingSerializer
    pagination_class = ListingPagination
    parser_classes = (JSONParser, MultiPartParser, FormParser)

    def get_throttles(self):
        if self.request.method == 'POST':
            return [ListingCreateThrottle()]
        return []

    def get_permissions(self):
        if self.request.method == 'POST':
            return [permissions.IsAuthenticated(), HasAcceptedCurrentLegalAgreements(), IsVerifiedStudent()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        queryset = (
            Listing.objects
            .filter(status=Listing.Status.ACTIVE, seller__is_active=True)
            .select_related('seller', 'seller__university')
            .annotate(effective_price=Coalesce('price', 'rental_price'))
        )

        params = self.request.query_params

        # Filter by seller_id (positive integers only; invalid values rejected with HTTP 400)
        raw_seller_id = params.get('seller_id', '').strip()
        if raw_seller_id:
            try:
                seller_id = int(raw_seller_id)
            except (TypeError, ValueError):
                raise ValidationError({'seller_id': 'seller_id must be a positive integer.'})
            if seller_id < 1:
                raise ValidationError({'seller_id': 'seller_id must be a positive integer.'})
            if seller_id > 9223372036854775807:
                return queryset.none()
            queryset = queryset.filter(seller_id=seller_id)

        # Search by title and description across the full eligible dataset
        search = (params.get('search') or params.get('q') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) | Q(description__icontains=search)
            )

        # Filter by category
        category = params.get('category', '').strip()
        if category and category.upper() != 'ALL':
            queryset = queryset.filter(category__iexact=category)

        # Filter by condition
        condition = params.get('condition', '').strip().upper()
        if condition and condition != 'ALL':
            valid_conditions = {choice[0] for choice in Listing.Condition.choices}
            if condition in valid_conditions:
                queryset = queryset.filter(condition=condition)
            else:
                raise ValidationError({'condition': 'Invalid condition filter value.'})

        # Filter by listing_type (accept listing_type or type alias)
        listing_type = (params.get('listing_type') or params.get('type') or '').strip().upper()
        if listing_type and listing_type != 'ALL':
            if listing_type in (Listing.ListingType.SELL, Listing.ListingType.RENT):
                queryset = queryset.filter(listing_type=listing_type)
            else:
                raise ValidationError({'listing_type': 'Invalid listing_type. Must be SELL or RENT.'})

        # Price-range validation & filtering (rejects non-finite Decimals and inverted ranges safely)
        min_price = None
        min_price_raw = params.get('min_price', '').strip()
        if min_price_raw:
            try:
                min_price = Decimal(min_price_raw)
            except InvalidOperation:
                raise ValidationError({'min_price': 'Invalid minimum price value.'})
            if not min_price.is_finite():
                raise ValidationError({'min_price': 'Invalid minimum price value.'})
            if min_price < Decimal('0.00'):
                raise ValidationError({'min_price': 'Minimum price cannot be negative.'})
            queryset = queryset.filter(effective_price__gte=min_price)

        max_price = None
        max_price_raw = params.get('max_price', '').strip()
        if max_price_raw:
            try:
                max_price = Decimal(max_price_raw)
            except InvalidOperation:
                raise ValidationError({'max_price': 'Invalid maximum price value.'})
            if not max_price.is_finite():
                raise ValidationError({'max_price': 'Invalid maximum price value.'})
            if max_price < Decimal('0.00'):
                raise ValidationError({'max_price': 'Maximum price cannot be negative.'})
            queryset = queryset.filter(effective_price__lte=max_price)

        if min_price is not None and max_price is not None and min_price > max_price:
            raise ValidationError({'min_price': 'Minimum price cannot exceed maximum price.'})

        # Deterministic sorting with listing id as final tie-breaker
        sort = (params.get('sort') or params.get('ordering') or 'newest').strip().lower()
        if sort in ('lowest_price', 'price_asc', 'lowest', 'price'):
            queryset = queryset.order_by('effective_price', '-created_at', '-id')
        elif sort in ('highest_price', 'price_desc', 'highest', '-price'):
            queryset = queryset.order_by('-effective_price', '-created_at', '-id')
        else:
            queryset = queryset.order_by('-created_at', '-id')

        return queryset

    def create(self, request, *args, **kwargs):
        attempt_id = None
        if getattr(request, 'FILES', None):
            try:
                attempt_id = reserve_image_upload_attempt(
                    user=request.user,
                    listing=None,
                    client_ip=get_client_ip(request),
                )
                validate_single_image_request(request)
            except ImageRateLimitError as exc:
                response = Response(
                    {'code': exc.code, 'detail': exc.message, 'retry_after': exc.retry_after},
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )
                if exc.retry_after is not None:
                    response['Retry-After'] = str(exc.retry_after)
                return response
            except ImageValidationError as exc:
                return Response({'image': [exc.message]}, status=status.HTTP_400_BAD_REQUEST)

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        listing = serializer.save(seller=self.request.user)
        if attempt_id:
            mark_image_upload_accepted(attempt_id, listing=listing)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)


class ListingDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ListingSerializer
    parser_classes = (JSONParser, MultiPartParser, FormParser)
    queryset = Listing.objects.select_related('seller', 'seller__university').all()

    def _is_unverified_owner_safety_request(self):
        if self.request.method != 'PATCH':
            return False
        if getattr(self.request, 'FILES', None):
            return False
        try:
            data = self.request.data
        except Exception:
            return False
        if not isinstance(data, dict) or not data:
            return False
        keys = set(data.keys())
        if not keys.issubset({'show_phone_number', 'remove_image', 'image'}):
            return False
        if 'show_phone_number' in keys and data.get('show_phone_number') not in (False, 'false', 'False', '0'):
            return False
        if 'remove_image' in keys and data.get('remove_image') not in (True, 'true', 'True', '1'):
            return False
        if 'image' in keys and data.get('image') is not None:
            return False
        return True

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [permissions.AllowAny()]
        if self.request.method == 'DELETE' or self._is_unverified_owner_safety_request():
            return [permissions.IsAuthenticated(), HasAcceptedCurrentLegalAgreements(), IsSellerOrReadOnly()]
        return [
            permissions.IsAuthenticated(),
            HasAcceptedCurrentLegalAgreements(),
            IsVerifiedStudent(),
            IsSellerOrReadOnly(),
        ]

    def get_object(self):
        obj = super().get_object()
        # Non-active listings and listings of inactive sellers are only visible to their owner
        if self.request.method in permissions.SAFE_METHODS and (
            obj.status != Listing.Status.ACTIVE or not obj.seller.is_active
        ):
            if not self.request.user.is_authenticated or obj.seller_id != self.request.user.id:
                raise NotFound('Listing not found.')
        return obj

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()

        attempt_id = None
        if getattr(request, 'FILES', None):
            try:
                attempt_id = reserve_image_upload_attempt(
                    user=request.user,
                    listing=instance,
                    client_ip=get_client_ip(request),
                )
                validate_single_image_request(request)
            except ImageRateLimitError as exc:
                response = Response(
                    {'code': exc.code, 'detail': exc.message, 'retry_after': exc.retry_after},
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )
                if exc.retry_after is not None:
                    response['Retry-After'] = str(exc.retry_after)
                return response
            except ImageValidationError as exc:
                return Response({'image': [exc.message]}, status=status.HTTP_400_BAD_REQUEST)

        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        if attempt_id:
            mark_image_upload_accepted(attempt_id, listing=updated)
        return Response(serializer.data)

    def perform_destroy(self, instance):
        with transaction.atomic():
            locked = Listing.objects.select_for_update().get(pk=instance.pk)
            old_name = locked.image.name if locked.image else None
            old_storage = locked.image.storage if locked.image else None
            locked.delete()
            if old_name:
                schedule_image_cleanup_after_commit(old_storage, old_name)


class ListingImageDeleteView(APIView):
    """
    Explicit owner-only endpoint to remove a listing's product photograph.
    Accessible to unverified owners for privacy/safety.
    """
    permission_classes = [permissions.IsAuthenticated, HasAcceptedCurrentLegalAgreements, IsSellerOrReadOnly]

    def delete(self, request, pk):
        listing = generics.get_object_or_404(Listing, pk=pk)
        self.check_object_permissions(request, listing)

        with transaction.atomic():
            locked = Listing.objects.select_for_update().get(pk=listing.pk)
            old_name = locked.image.name if locked.image else None
            old_storage = locked.image.storage if locked.image else None
            if old_name:
                locked.image = None
                locked.save(update_fields=['image', 'updated_at'])
                schedule_image_cleanup_after_commit(old_storage, old_name)

        return Response(status=status.HTTP_204_NO_CONTENT)


class MyListingsView(generics.ListAPIView):
    serializer_class = ListingSerializer
    permission_classes = [permissions.IsAuthenticated, HasAcceptedCurrentLegalAgreements]

    def get_queryset(self):
        return (
            Listing.objects
            .filter(seller=self.request.user)
            .select_related('seller', 'seller__university')
            .order_by('-created_at')
        )


class ListingContactView(APIView):
    """
    Protected contact disclosure endpoint returning the seller's mobile number
    only to eligible, verified students from the same university when consented.
    """
    permission_classes = [permissions.IsAuthenticated, HasAcceptedCurrentLegalAgreements, IsVerifiedStudent]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response['Cache-Control'] = 'private, no-store'
        response['Pragma'] = 'no-cache'
        return response

    def post(self, request, pk):
        try:
            mobile_number = reveal_listing_phone(
                user=request.user,
                listing_id=pk,
                client_ip=get_client_ip(request),
            )
            return Response(
                {'mobile_number': mobile_number},
                status=status.HTTP_200_OK,
            )
        except ContactAccessError as exc:
            payload = {
                'code': exc.code,
                'detail': exc.message,
            }
            if exc.retry_after is not None:
                payload['retry_after'] = exc.retry_after
            response = Response(payload, status=exc.status_code)
            if isinstance(exc, ContactRateLimitError) and exc.retry_after is not None:
                response['Retry-After'] = str(exc.retry_after)
            return response


class WishlistMutationThrottle(UserRateThrottle):
    scope = 'wishlist'


class WishlistListView(APIView):
    """
    Return the authenticated active user's saved Wishlist entries in a single query.
    University verification is not required.
    """
    permission_classes = [permissions.IsAuthenticated, HasAcceptedCurrentLegalAgreements, IsActiveAuthenticatedUser]

    def get(self, request):
        entries = (
            Wishlist.objects
            .filter(user=request.user)
            .select_related('listing', 'listing__seller')
            .order_by('-created_at', '-id')
        )
        serializer = WishlistItemSerializer(entries, many=True, context={'request': request})
        results = serializer.data
        return Response({'count': len(results), 'results': results}, status=status.HTTP_200_OK)


class WishlistIdsView(APIView):
    """
    Lightweight endpoint returning only the authenticated user's saved listing IDs and count.
    """
    permission_classes = [permissions.IsAuthenticated, HasAcceptedCurrentLegalAgreements, IsActiveAuthenticatedUser]

    def get(self, request):
        listing_ids = list(
            Wishlist.objects
            .filter(user=request.user)
            .order_by('-created_at', '-id')
            .values_list('listing_id', flat=True)
        )
        return Response({'count': len(listing_ids), 'listing_ids': listing_ids}, status=status.HTTP_200_OK)


class WishlistItemView(APIView):
    """
    Idempotently save (POST) or remove (DELETE) a listing in the authenticated user's Wishlist.
    """
    permission_classes = [permissions.IsAuthenticated, HasAcceptedCurrentLegalAgreements, IsActiveAuthenticatedUser]
    throttle_classes = [WishlistMutationThrottle]

    def post(self, request, listing_id):
        try:
            entry, created = save_listing_to_wishlist(request.user, listing_id)
        except WishlistError as exc:
            return Response(
                {'code': exc.code, 'detail': exc.message},
                status=exc.status_code,
            )

        serializer = WishlistItemSerializer(entry, context={'request': request})
        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def delete(self, request, listing_id):
        try:
            remove_listing_from_wishlist(request.user, listing_id)
        except WishlistError as exc:
            return Response(
                {'code': exc.code, 'detail': exc.message},
                status=exc.status_code,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)
