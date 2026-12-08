from django.contrib import admin
from .models import Notification


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'notification_type',
        'recipient_id',
        'is_read',
        'group_count',
        'created_at',
        'updated_at',
    )
    list_filter = ('notification_type', 'is_read', 'created_at', 'updated_at')
    search_fields = ('title', 'message')
    raw_id_fields = ('recipient', 'actor', 'listing', 'conversation', 'campus_request')
    readonly_fields = (
        'recipient',
        'actor',
        'notification_type',
        'title',
        'message',
        'listing',
        'conversation',
        'campus_request',
        'group_key',
        'group_count',
        'dedup_key',
        'read_at',
        'created_at',
        'updated_at',
    )

    def has_add_permission(self, request):
        return False
