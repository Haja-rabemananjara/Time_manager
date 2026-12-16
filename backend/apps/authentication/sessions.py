"""Signed-in devices: opened at login, closed at logout or from another device."""

from django.conf import settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from .devices import device_label
from .models import Session


def open_session(user, request) -> RefreshToken:
    """A new session for this device, and the tokens that carry its id."""
    from .serializers import LoginSerializer

    _forget_old(user)
    session = Session.objects.create(
        user=user, device=device_label(request.META.get("HTTP_USER_AGENT"))
    )
    refresh = LoginSerializer.get_token(user)
    refresh["sid"] = str(session.id)
    return refresh


def _forget_old(user) -> None:
    """A session unused for longer than a refresh token lives can never return."""
    limit = timezone.now() - settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"]
    Session.objects.filter(user=user, last_seen_at__lt=limit).delete()
