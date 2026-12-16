"""Signed-in devices: opened at login, closed at logout or from another device."""

from django.conf import settings
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.tokens import RefreshToken

from .devices import device_label
from .models import Session


class SessionClosed(AuthenticationFailed):
    default_detail = "Cette session a été fermée."
    default_code = "session_closed"


def is_open(sid: str | None) -> bool:
    """Tokens issued before sessions existed carry no sid: they stay valid."""
    return sid is None or Session.objects.filter(id=sid, revoked_at__isnull=True).exists()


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


def touch(sid: str | None) -> bool:
    """Notes that the session is in use; False once it has been closed.

    Tokens issued before sessions existed carry no sid: they stay valid.
    """
    if sid is None:
        return True
    return bool(
        Session.objects.filter(id=sid, revoked_at__isnull=True).update(last_seen_at=timezone.now())
    )


def close(sid: str | None) -> None:
    """Ends the session: its tokens are refused from now on."""
    if sid is not None:
        Session.objects.filter(id=sid, revoked_at__isnull=True).update(revoked_at=timezone.now())


def open_sessions(user):
    """The devices still signed in, the most recently used first."""
    limit = timezone.now() - settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"]
    return Session.objects.filter(user=user, revoked_at__isnull=True, last_seen_at__gte=limit)


def close_others(user, keep: str | None) -> int:
    """Signs out every other device; returns how many were closed."""
    return (
        open_sessions(user).exclude(id=keep).update(revoked_at=timezone.now())
        if keep
        else open_sessions(user).update(revoked_at=timezone.now())
    )
