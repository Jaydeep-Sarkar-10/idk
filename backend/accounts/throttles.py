import hashlib
from rest_framework.throttling import SimpleRateThrottle

from .verification_service import get_client_ip


class TrustedIPRateThrottle(SimpleRateThrottle):
    """
    Base IP rate throttle using `get_client_ip(request)` so spoofed
    X-Forwarded-For headers are ignored unless `TRUST_X_FORWARDED_FOR=True`.
    """

    def get_cache_key(self, request, view):
        ident = get_client_ip(request) or self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {'scope': self.scope, 'ident': ident}


class LoginIPThrottle(TrustedIPRateThrottle):
    scope = 'login'


class LoginIdentifierThrottle(SimpleRateThrottle):
    """
    Per-identifier login throttle using a hashed normalized identifier so temporary
    rate limits target credential stuffing without permanently locking student accounts.
    """
    scope = 'login_identifier'

    def get_cache_key(self, request, view):
        raw_ident = (request.data.get('identifier') or '').strip().lower()
        if not raw_ident:
            return None
        digest = hashlib.sha256(raw_ident.encode('utf-8')).hexdigest()
        return self.cache_format % {'scope': self.scope, 'ident': digest}


class SignupIPThrottle(TrustedIPRateThrottle):
    scope = 'signup'


class GoogleAuthIPThrottle(TrustedIPRateThrottle):
    scope = 'google_auth'


class TokenRefreshIPThrottle(TrustedIPRateThrottle):
    scope = 'token_refresh'


class LegalAcceptRateThrottle(SimpleRateThrottle):
    scope = 'legal_accept'

    def get_cache_key(self, request, view):
        if request.user and request.user.is_authenticated:
            ident = str(request.user.pk)
        else:
            ident = get_client_ip(request)
        return self.cache_format % {'scope': self.scope, 'ident': ident}
