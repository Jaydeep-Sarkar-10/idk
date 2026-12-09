from decimal import Decimal, InvalidOperation
from django.db.models import Q
from rest_framework import generics, permissions
from rest_framework.pagination import PageNumberPagination
from rest_framework.exceptions import ValidationError, NotFound
from rest_framework.throttling import UserRateThrottle

from accounts.permissions import HasAcceptedCurrentLegalAgreements, IsVerifiedStudent
from .models import Request
from .serializers import RequestSerializer
from .permissions import IsRequestOwnerOrReadOnly


class RequestPagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = 'page_size'
    max_page_size = 50


class RequestCreateThrottle(UserRateThrottle):
    scope = 'request_create'


class RequestListCreateView(generics.ListCreateAPIView):
    serializer_class = RequestSerializer
    pagination_class = RequestPagination

    def get_throttles(self):
        if self.request.method == 'POST':
            return [RequestCreateThrottle()]
        return []

    def get_permissions(self):
        if self.request.method == 'POST':
            return [permissions.IsAuthenticated(), HasAcceptedCurrentLegalAgreements(), IsVerifiedStudent()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        queryset = (
            Request.objects
            .filter(status=Request.Status.OPEN)
            .select_related('user')
            .order_by('-created_at')
        )

        params = self.request.query_params

        # Filter by category
        category = params.get('category', '').strip()
        if category and category.upper() != 'ALL':
            queryset = queryset.filter(category__iexact=category)

        # Search by title and description
        search = (params.get('search') or params.get('q') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) | Q(description__icontains=search)
            )

        # Budget filtering
        min_budget_raw = params.get('min_budget', '').strip()
        if min_budget_raw:
            try:
                min_val = Decimal(min_budget_raw)
                if min_val < Decimal('0.00'):
                    raise ValidationError({'min_budget': 'Minimum budget filter cannot be negative.'})
                queryset = queryset.filter(
                    Q(max_budget__gte=min_val)
                    | Q(max_budget__isnull=True, min_budget__gte=min_val)
                )
            except InvalidOperation:
                raise ValidationError({'min_budget': 'Invalid minimum budget filter value.'})

        max_budget_raw = params.get('max_budget', '').strip()
        if max_budget_raw:
            try:
                max_val = Decimal(max_budget_raw)
                if max_val < Decimal('0.00'):
                    raise ValidationError({'max_budget': 'Maximum budget filter cannot be negative.'})
                queryset = queryset.filter(
                    Q(min_budget__lte=max_val)
                    | Q(min_budget__isnull=True, max_budget__lte=max_val)
                )
            except InvalidOperation:
                raise ValidationError({'max_budget': 'Invalid maximum budget filter value.'})

        return queryset

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class RequestDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = RequestSerializer
    queryset = Request.objects.select_related('user').all()

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [permissions.AllowAny()]
        if self.request.method == 'DELETE':
            return [permissions.IsAuthenticated(), HasAcceptedCurrentLegalAgreements(), IsRequestOwnerOrReadOnly()]
        return [
            permissions.IsAuthenticated(),
            HasAcceptedCurrentLegalAgreements(),
            IsVerifiedStudent(),
            IsRequestOwnerOrReadOnly(),
        ]

    def get_object(self):
        obj = super().get_object()
        if self.request.method in permissions.SAFE_METHODS and obj.status != Request.Status.OPEN:
            if not self.request.user.is_authenticated or obj.user_id != self.request.user.id:
                raise NotFound('Request not found.')
        return obj


class MyRequestsView(generics.ListAPIView):
    serializer_class = RequestSerializer
    permission_classes = [permissions.IsAuthenticated, HasAcceptedCurrentLegalAgreements]

    def get_queryset(self):
        return (
            Request.objects
            .filter(user=self.request.user)
            .select_related('user')
            .order_by('-created_at')
        )
