from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken


class VersionedJWTAuthentication(JWTAuthentication):
    """
    Extends SimpleJWT authentication to enforce per-user `auth_version` checks
    directly against PostgreSQL. Incrementing `user.auth_version` on password reset
    immediately rejects previously issued access tokens.
    """

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        token_version = validated_token.get('auth_version')
        effective_version = 1 if token_version is None else token_version
        if effective_version != user.auth_version:
            raise InvalidToken('Session is no longer valid. Please log in again.')
        return user
