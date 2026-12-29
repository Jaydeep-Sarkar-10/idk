from django.db.models import Q
from rest_framework import generics, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasAcceptedCurrentLegalAgreements
from chat.models import Message
from .models import Notification
from .permissions import IsActiveAuthenticatedUser
from .serializers import MARKETPLACE_TYPES, MESSAGE_TYPES, NotificationSerializer
from .services import (
    get_unread_notification_count,
    mark_all_notifications_read,
    mark_notification_read,
)


class NotificationPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 50

    def get_page_size(self, request):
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


class PrivateNotificationHeadersMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response['Cache-Control'] = 'private, no-store'
        response['Pragma'] = 'no-cache'
        return response


class NotificationListView(PrivateNotificationHeadersMixin, generics.ListAPIView):
    permission_classes = [IsActiveAuthenticatedUser, HasAcceptedCurrentLegalAgreements]
    serializer_class = NotificationSerializer
    pagination_class = NotificationPagination

    def get_queryset(self):
        queryset = (
            Notification.objects
            .filter(recipient=self.request.user)
            .select_related('listing', 'listing__seller', 'conversation', 'campus_request')
            .order_by('-updated_at', '-id')
        )

        params = self.request.query_params

        unread_raw = params.get('unread')
        if unread_raw is not None and unread_raw.strip() != '':
            val = unread_raw.strip().lower()
            if val in ('true', '1', 'yes'):
                queryset = queryset.filter(is_read=False)
            elif val in ('false', '0', 'no'):
                queryset = queryset.filter(is_read=True)
            else:
                raise ValidationError({'unread': 'Invalid unread filter. Expected true or false.'})

        category = (params.get('category') or '').strip().lower()
        if category and category != 'all':
            if category == 'messages':
                queryset = queryset.filter(notification_type__in=MESSAGE_TYPES)
            elif category == 'marketplace':
                queryset = queryset.filter(notification_type__in=MARKETPLACE_TYPES)
            else:
                raise ValidationError({'category': 'Invalid category filter. Use messages or marketplace.'})

        return queryset


class NotificationUnreadCountView(PrivateNotificationHeadersMixin, APIView):
    permission_classes = [IsActiveAuthenticatedUser, HasAcceptedCurrentLegalAgreements]

    def get(self, request):
        unread_count = get_unread_notification_count(request.user.id)
        unread_message_count = (
            Message.objects.filter(
                Q(conversation__buyer_id=request.user.id)
                | Q(conversation__seller_id=request.user.id),
                is_read=False,
            )
            .exclude(sender_id=request.user.id)
            .count()
        )
        return Response(
            {
                'unread_count': unread_count,
                'unread_message_count': unread_message_count,
            },
            status=status.HTTP_200_OK,
        )


class NotificationMarkReadView(PrivateNotificationHeadersMixin, APIView):
    permission_classes = [IsActiveAuthenticatedUser, HasAcceptedCurrentLegalAgreements]

    def patch(self, request, pk):
        notif = (
            Notification.objects
            .select_related('listing', 'listing__seller', 'conversation', 'campus_request')
            .filter(pk=pk, recipient=request.user)
            .first()
        )
        if not notif:
            raise NotFound('Notification not found.')

        updated = mark_notification_read(user_id=request.user.id, notification_id=pk)
        if not updated:
            raise NotFound('Notification not found.')

        serializer = NotificationSerializer(updated, context={'request': request})
        return Response(serializer.data, status=status.HTTP_200_OK)


class NotificationMarkAllReadView(PrivateNotificationHeadersMixin, APIView):
    permission_classes = [IsActiveAuthenticatedUser, HasAcceptedCurrentLegalAgreements]

    def post(self, request):
        result = mark_all_notifications_read(user_id=request.user.id)
        return Response(result, status=status.HTTP_200_OK)


class NotificationDeleteView(PrivateNotificationHeadersMixin, APIView):
    permission_classes = [IsActiveAuthenticatedUser, HasAcceptedCurrentLegalAgreements]

    def delete(self, request, pk):
        deleted_count, _ = Notification.objects.filter(pk=pk, recipient=request.user).delete()
        if deleted_count == 0:
            raise NotFound('Notification not found.')
        return Response(status=status.HTTP_204_NO_CONTENT)
