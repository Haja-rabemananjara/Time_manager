from django.contrib.auth.models import AnonymousUser
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import BasePermission

from apps.clocks.kiosks import kiosk_for_device_key
from apps.clocks.models import Kiosk

KIOSK_HEADER = "X-Kiosk-Key"


class KioskKeyAuthentication(BaseAuthentication):
    """Identifies a kiosk screen by its device key. A kiosk is never a user."""

    def authenticate(self, request):
        raw_key = request.headers.get(KIOSK_HEADER)
        if not raw_key:
            return None
        kiosk = kiosk_for_device_key(raw_key)
        if kiosk is None:
            raise AuthenticationFailed("Borne inconnue ou désactivée.")
        return AnonymousUser(), kiosk

    def authenticate_header(self, request):
        return "Kiosk"


class IsKiosk(BasePermission):
    """Allow access to an authenticated kiosk only."""

    def has_permission(self, request, view) -> bool:  # type: ignore[override]
        return isinstance(request.auth, Kiosk)


class KioskKeyScheme(OpenApiAuthenticationExtension):
    """Describes the kiosk header in the OpenAPI schema."""

    target_class = "apps.clocks.authentication.KioskKeyAuthentication"
    name = "KioskKey"

    def get_security_definition(self, auto_schema):
        return {"type": "apiKey", "in": "header", "name": KIOSK_HEADER}
