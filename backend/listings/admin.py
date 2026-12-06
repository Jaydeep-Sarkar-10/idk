from django.contrib import admin
from .models import ContactAttemptLog, ContactRevealLog, ImageUploadAttemptLog, Listing


@admin.register(Listing)
class ListingAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'title',
        'seller',
        'listing_type',
        'category',
        'price',
        'rental_price',
        'security_deposit',
        'status',
        'show_phone_number',
        'has_image',
        'created_at',
    )
    list_filter = ('listing_type', 'status', 'show_phone_number', 'category', 'created_at')
    search_fields = ('title', 'description', 'seller__username', 'category')
    readonly_fields = ('created_at', 'updated_at')

    @admin.display(boolean=True, description='Has Image')
    def has_image(self, obj):
        return bool(obj.image)


@admin.register(ContactRevealLog)
class ContactRevealLogAdmin(admin.ModelAdmin):
    list_display = ('id', 'viewer', 'seller', 'listing', 'created_at')
    list_filter = ('created_at',)
    search_fields = ('viewer__username', 'seller__username', 'listing__title')
    readonly_fields = ('viewer', 'seller', 'listing', 'created_at')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(ImageUploadAttemptLog)
class ImageUploadAttemptLogAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'listing', 'request_ip', 'was_accepted', 'created_at')
    list_filter = ('was_accepted', 'created_at')
    search_fields = ('user__username', 'request_ip')
    readonly_fields = ('user', 'listing', 'request_ip', 'was_accepted', 'created_at')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(ContactAttemptLog)
class ContactAttemptLogAdmin(admin.ModelAdmin):
    list_display = ('id', 'viewer', 'request_ip', 'was_disclosed', 'created_at')
    list_filter = ('was_disclosed', 'created_at')
    search_fields = ('viewer__username', 'request_ip')
    readonly_fields = ('viewer', 'request_ip', 'was_disclosed', 'created_at')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
