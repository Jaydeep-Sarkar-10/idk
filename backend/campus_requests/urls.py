from django.urls import path
from .views import RequestListCreateView, RequestDetailView, MyRequestsView

app_name = 'campus_requests'

urlpatterns = [
    path('', RequestListCreateView.as_view(), name='request_list_create'),
    path('my-requests/', MyRequestsView.as_view(), name='my_requests'),
    path('<int:pk>/', RequestDetailView.as_view(), name='request_detail'),
]
