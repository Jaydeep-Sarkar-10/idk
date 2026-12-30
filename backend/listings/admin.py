from django.contrib import admin
from .models import ContactAttemptLog, ContactRevealLog, ImageUploadAttemptLog, Listing, Wishlist


@admin.register(Listing)
class ListingAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'title',
        'seller',
        'listing_type',
        'category',
        'condition',
        'pickup_location',
        'price',
        'rental_price',
        'security_deposit',
        'status',
        'show_phone_number',
        'has_image',
        'created_at',
    )
    list_filter = ('listing_type', 'condition', 'status', 'show_phone_number', 'category', 'created_at')
    search_fields = ('title', 'description', 'seller__username', 'category', 'pickup_location')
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


@admin.register(Wishlist)
class WishlistAdmin(admin.ModelAdmin):
    list_display = ('id', 'user_id', 'username_display', 'listing_id', 'created_at')
    list_filter = ('created_at',)
    search_fields = ('user__username', 'user__id', 'listing__id', 'listing__title')
    readonly_fields = ('created_at',)
    raw_id_fields = ('user', 'listing')

    @admin.display(description='Username', ordering='user__username')
    def username_display(self, obj):
        return obj.user.username
