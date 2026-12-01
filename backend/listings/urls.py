from django.urls import path
from .views import ListingListCreateView, ListingDetailView, MyListingsView

app_name = 'listings'

urlpatterns = [
    path('', ListingListCreateView.as_view(), name='listing_list_create'),
    path('my-listings/', MyListingsView.as_view(), name='my_listings'),
    path('<int:pk>/', ListingDetailView.as_view(), name='listing_detail'),
]
