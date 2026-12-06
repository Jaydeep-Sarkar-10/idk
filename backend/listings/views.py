from decimal import Decimal, InvalidOperation
from django.db.models import Q
from django.db.models.functions import Coalesce
from rest_framework import generics, permissions
from rest_framework.exceptions import ValidationError, NotFound

from accounts.permissions import IsVerifiedStudent
from .models import Listing
from .serializers import ListingSerializer
from .permissions import IsSellerOrReadOnly


class ListingListCreateView(generics.ListCreateAPIView):
    serializer_class = ListingSerializer

    def get_permissions(self):
        if self.request.method == 'POST':
            return [permissions.IsAuthenticated(), IsVerifiedStudent()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        queryset = (
            Listing.objects
            .filter(status=Listing.Status.ACTIVE)
            .select_related('seller')
            .annotate(effective_price=Coalesce('price', 'rental_price'))
        )

        params = self.request.query_params

        # Filter by category
        category = params.get('category', '').strip()
        if category and category.upper() != 'ALL':
            queryset = queryset.filter(category__iexact=category)

        # Filter by listing_type (accept listing_type or type alias)
        listing_type = (params.get('listing_type') or params.get('type') or '').strip().upper()
        if listing_type and listing_type != 'ALL':
            if listing_type in (Listing.ListingType.SELL, Listing.ListingType.RENT):
                queryset = queryset.filter(listing_type=listing_type)
            else:
                raise ValidationError({'listing_type': 'Invalid listing_type. Must be SELL or RENT.'})

        # Search by title and description
        search = (params.get('search') or params.get('q') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) | Q(description__icontains=search)
            )

        # Price-range filtering
        min_price_raw = params.get('min_price', '').strip()
        if min_price_raw:
            try:
                min_price = Decimal(min_price_raw)
                if min_price < Decimal('0.00'):
                    raise ValidationError({'min_price': 'Minimum price cannot be negative.'})
                queryset = queryset.filter(effective_price__gte=min_price)
            except InvalidOperation:
                raise ValidationError({'min_price': 'Invalid minimum price value.'})

        max_price_raw = params.get('max_price', '').strip()
        if max_price_raw:
            try:
                max_price = Decimal(max_price_raw)
                if max_price < Decimal('0.00'):
                    raise ValidationError({'max_price': 'Maximum price cannot be negative.'})
                queryset = queryset.filter(effective_price__lte=max_price)
            except InvalidOperation:
                raise ValidationError({'max_price': 'Invalid maximum price value.'})

        # Sorting
        sort = (params.get('sort') or params.get('ordering') or 'newest').strip().lower()
        if sort in ('lowest_price', 'price_asc', 'lowest', 'price'):
            queryset = queryset.order_by('effective_price', '-created_at')
        elif sort in ('highest_price', 'price_desc', 'highest', '-price'):
            queryset = queryset.order_by('-effective_price', '-created_at')
        else:
            queryset = queryset.order_by('-created_at')

        return queryset

    def perform_create(self, serializer):
        serializer.save(seller=self.request.user)


class ListingDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ListingSerializer
    queryset = Listing.objects.select_related('seller').all()

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [permissions.AllowAny()]
        if self.request.method == 'DELETE':
            return [permissions.IsAuthenticated(), IsSellerOrReadOnly()]
        return [permissions.IsAuthenticated(), IsVerifiedStudent(), IsSellerOrReadOnly()]

    def get_object(self):
        obj = super().get_object()
        # Non-active listings are only visible to their owner
        if self.request.method in permissions.SAFE_METHODS and obj.status != Listing.Status.ACTIVE:
            if not self.request.user.is_authenticated or obj.seller_id != self.request.user.id:
                raise NotFound('Listing not found.')
        return obj


class MyListingsView(generics.ListAPIView):
    serializer_class = ListingSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return (
            Listing.objects
            .filter(seller=self.request.user)
            .select_related('seller')
            .order_by('-created_at')
        )
