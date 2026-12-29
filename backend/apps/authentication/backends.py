from drf_spectacular.contrib.rest_framework_simplejwt import SimpleJWTScheme
from rest_framework_simplejwt.authentication import JWTAuthentication

from .sessions import SessionClosed, is_open


class SessionJWTAuthentication(JWTAuthentication):
    """The usual access token, refused at once when its session was closed.

    Without it, a device logged out from elsewhere would keep working until
    its access token expires.
    """

    def get_validated_token(self, raw_token):
        token = super().get_validated_token(raw_token)
        if not is_open(token.get("sid")):
            raise SessionClosed
        return token


class SessionJWTScheme(SimpleJWTScheme):
    """Same bearer scheme in the API documentation."""

    target_class = "apps.authentication.backends.SessionJWTAuthentication"
