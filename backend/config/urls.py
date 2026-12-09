from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from .health import HealthLiveView, HealthReadyView

urlpatterns = [
    path('health/live/', HealthLiveView.as_view(), name='health_live'),
    path('health/ready/', HealthReadyView.as_view(), name='health_ready'),
    path('admin/', admin.site.urls),
    path('api/accounts/', include('accounts.urls')),
    path('api/listings/', include('listings.urls')),
    path('api/requests/', include('campus_requests.urls')),
    path('api/chat/', include('chat.urls')),
    path('api/notifications/', include('notifications.urls')),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
