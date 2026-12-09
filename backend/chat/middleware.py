import logging
from urllib.parse import parse_qs
from django.core.signing import TimestampSigner, BadSignature, SignatureExpired
from django.core.cache import cache
from django.contrib.auth.models import AnonymousUser
from django.contrib.auth import get_user_model
from channels.db import database_sync_to_async
from accounts.agreement_service import has_accepted_current_legal_agreements

logger = logging.getLogger(__name__)
User = get_user_model()


@database_sync_to_async
def get_user_from_id(user_id, expected_auth_version=None):
    try:
        user = User.objects.select_related('university').get(
            id=user_id,
            is_active=True,
            is_student_verified=True,
            university__is_active=True,
        )
        effective_version = 1 if expected_auth_version is None else expected_auth_version
        if user.auth_version != effective_version:
            return AnonymousUser()
        if not has_accepted_current_legal_agreements(user):
            return AnonymousUser()
        return user
    except User.DoesNotExist:
        return AnonymousUser()


class TicketAuthMiddleware:
    """
    Channels middleware that extracts and atomically redeems a short-lived, single-use
    signed ticket from the WebSocket query string (?ticket=...).
    Uses atomic `cache.add` on a redemption marker so concurrent connection attempts
    cannot replay or double-spend a ticket. Never logs ticket secrets.
    """
    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if scope.get('type') == 'websocket':
            query_string = scope.get('query_string', b'').decode('utf-8')
            params = parse_qs(query_string)
            ticket_values = params.get('ticket')

            if ticket_values:
                raw_ticket = ticket_values[0]
                signer = TimestampSigner(salt='ws-chat-ticket')
                try:
                    # Validates signature and maximum age (60 seconds)
                    payload = signer.unsign_object(raw_ticket, max_age=60)
                    user_id = payload.get('user_id')
                    payload_auth_version = payload.get('auth_version')
                    nonce = payload.get('nonce')

                    if user_id and nonce:
                        cache_key = f"ws_ticket_{nonce}"
                        used_key = f"ws_ticket_used_{nonce}"
                        cached_val = cache.get(cache_key)
                        if isinstance(cached_val, dict):
                            cached_uid = cached_val.get('user_id')
                            cached_version = cached_val.get('auth_version')
                        else:
                            cached_uid = cached_val
                            cached_version = payload_auth_version

                        if cached_uid is not None and cached_uid == user_id and cache.add(used_key, 1, timeout=65):
                            cache.delete(cache_key)
                            expected_version = payload_auth_version if payload_auth_version is not None else cached_version
                            user = await get_user_from_id(user_id, expected_auth_version=expected_version)
                            scope['user'] = user
                            if getattr(user, 'is_authenticated', False):
                                scope['auth_version'] = user.auth_version
                        else:
                            logger.warning('Rejected replayed, expired, or mismatched WebSocket ticket nonce.')
                            scope['user'] = AnonymousUser()
                    else:
                        scope['user'] = AnonymousUser()
                except (BadSignature, SignatureExpired, Exception):
                    logger.warning('Rejected invalid or expired WebSocket ticket signature.')
                    scope['user'] = AnonymousUser()
            else:
                scope['user'] = AnonymousUser()
        else:
            scope.setdefault('user', AnonymousUser())

        return await self.inner(scope, receive, send)
