from django.contrib import admin
from .models import Listing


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
        'created_at',
    )
    list_filter = ('listing_type', 'status', 'category', 'created_at')
    search_fields = ('title', 'description', 'seller__username', 'category')
    readonly_fields = ('created_at', 'updated_at')
