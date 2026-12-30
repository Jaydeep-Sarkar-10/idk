from django.core.cache import cache
from django.db import connection
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthLiveView(APIView):
    """
    Minimal liveness endpoint verifying the ASGI/WSGI process is responsive.
    Exposes no credentials, hostnames, or internal environment details.
    """
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()

    def get(self, request):
        response = Response({'status': 'ok'}, status=status.HTTP_200_OK)
        response['Cache-Control'] = 'no-store'
        return response


class HealthReadyView(APIView):
    """
    Minimal readiness endpoint verifying PostgreSQL and configured cache connectivity.
    Returns sanitized status codes only without leaking DB/Redis hostnames or tracebacks.
    """
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()

    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute('SELECT 1')
                cursor.fetchone()
            cache.set('cu_marketplace:health_probe', '1', timeout=5)
            if cache.get('cu_marketplace:health_probe') != '1':
                raise RuntimeError('Cache probe failed')
        except Exception:
            response = Response({'status': 'unavailable'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
            response['Cache-Control'] = 'no-store'
            return response

        response = Response({'status': 'ready'}, status=status.HTTP_200_OK)
        response['Cache-Control'] = 'no-store'
        return response
