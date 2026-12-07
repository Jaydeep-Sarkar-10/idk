from django.urls import path
from .views import (
    ListingContactView,
    ListingDetailView,
    ListingImageDeleteView,
    ListingListCreateView,
    MyListingsView,
    WishlistIdsView,
    WishlistItemView,
    WishlistListView,
)

app_name = 'listings'

urlpatterns = [
    path('', ListingListCreateView.as_view(), name='listing_list_create'),
    path('my-listings/', MyListingsView.as_view(), name='my_listings'),
    path('wishlist/', WishlistListView.as_view(), name='wishlist_list'),
    path('wishlist/ids/', WishlistIdsView.as_view(), name='wishlist_ids'),
    path('wishlist/<int:listing_id>/', WishlistItemView.as_view(), name='wishlist_item'),
    path('<int:pk>/', ListingDetailView.as_view(), name='listing_detail'),
    path('<int:pk>/image/', ListingImageDeleteView.as_view(), name='listing_image_delete'),
    path('<int:pk>/contact/', ListingContactView.as_view(), name='listing_contact'),
]
