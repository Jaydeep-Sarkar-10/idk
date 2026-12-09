"""
ASGI config for config project.

It exposes the ASGI callable as a module-level variable named ``application``.
"""

import os
from urllib.parse import urlparse
from django.conf import settings
from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

# Initialize Django ASGI application early to ensure the AppRegistry
# is populated before importing code that may import ORM models.
django_asgi_app = get_asgi_application()

from channels.routing import ProtocolTypeRouter, URLRouter
from chat.routing import websocket_urlpatterns
from chat.middleware import TicketAuthMiddleware


def _is_trusted_ws_origin(origin_header):
    """
    Validate WebSocket Origin header against trusted frontend/CORS/CSRF origins
    and explicit non-wildcard ALLOWED_HOSTS. Never trusts '*' in production.
    """
    if not origin_header:
        return True

    parsed = urlparse(origin_header.strip())
    scheme = (parsed.scheme or '').lower()
    netloc = (parsed.netloc or '').lower()
    host = (parsed.hostname or '').lower()

    if scheme not in ('http', 'https') or not netloc or not host:
        return False

    trusted_origins = set()
    for raw in (
        list(getattr(settings, 'CORS_ALLOWED_ORIGINS', []) or [])
        + list(getattr(settings, 'CSRF_TRUSTED_ORIGINS', []) or [])
    ):
        p = urlparse(str(raw).strip())
        if p.scheme and p.netloc:
            trusted_origins.add(f'{p.scheme.lower()}://{p.netloc.lower()}')

    if getattr(settings, 'DEBUG', False):
        trusted_origins.update({
            'http://localhost:5173',
            'http://127.0.0.1:5173',
            'http://localhost:8000',
            'http://127.0.0.1:8000',
        })

    if f'{scheme}://{netloc}' in trusted_origins:
        return True

    allowed_hosts = [
        h.strip().lower()
        for h in (getattr(settings, 'ALLOWED_HOSTS', []) or [])
        if h.strip() and h.strip() != '*'
    ]
    return host in allowed_hosts


class TrustedWebSocketOriginMiddleware:
    """
    Rejects cross-site WebSocket handshakes carrying untrusted Origin headers
    before ticket redemption or socket acceptance.
    """

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if scope.get('type') == 'websocket':
            headers = dict(scope.get('headers') or [])
            raw_origin = headers.get(b'origin')
            origin = raw_origin.decode('latin-1') if raw_origin else None
            if origin is not None and not _is_trusted_ws_origin(origin):
                await send({'type': 'websocket.close', 'code': 4003})
                return
        return await self.inner(scope, receive, send)


application = ProtocolTypeRouter({
    'http': django_asgi_app,
    'websocket': TrustedWebSocketOriginMiddleware(
        TicketAuthMiddleware(
            URLRouter(websocket_urlpatterns)
        )
    ),
})
