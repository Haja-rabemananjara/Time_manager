"""Clock-in kiosks: a screen showing a code that changes every 30 seconds.

The seed never leaves the server: the screen fetches the current code with
its device key. Unlike a personal authenticator, a code is not single use,
since everyone arriving within the same 30 seconds scans the same one.
"""

import hashlib
import secrets

import pyotp
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.audit.services import record
from apps.clocks.models import Kiosk
from core.crypto import decrypt, encrypt

STEP_SECONDS = 30
DRIFT_STEPS = 1


class InvalidKioskCode(ValidationError):
    default_detail = "Code de borne invalide ou expiré."
    default_code = "invalid_kiosk_code"


def hash_device_key(raw_key: str) -> str:
    """The key is long and random, so a fast hash is enough and allows a lookup."""
    return hashlib.sha256(raw_key.encode()).hexdigest()


def create_kiosk(*, name: str, location: str, actor=None) -> tuple[Kiosk, str]:
    """A new kiosk and its device key, the only time the key exists in clear."""
    raw_key = secrets.token_urlsafe(32)
    kiosk = Kiosk.objects.create(
        name=name,
        location=location,
        totp_secret=encrypt(pyotp.random_base32()),
        device_key_hash=hash_device_key(raw_key),
    )
    record(
        actor=actor,
        action="kiosk_changed",
        entity_type="Kiosk",
        entity_id=kiosk.id,
        details={"change": "created"},
    )
    return kiosk, raw_key


def kiosk_for_device_key(raw_key: str) -> Kiosk | None:
    return Kiosk.objects.filter(device_key_hash=hash_device_key(raw_key), is_active=True).first()


def _totp(kiosk: Kiosk) -> pyotp.TOTP:
    return pyotp.TOTP(decrypt(kiosk.totp_secret))


def current_code(kiosk: Kiosk) -> tuple[str, int]:
    """The code to display and the seconds left before it changes."""
    now = int(timezone.now().timestamp())
    step = now // STEP_SECONDS
    return _totp(kiosk).at(step * STEP_SECONDS), STEP_SECONDS - now % STEP_SECONDS


def verify_kiosk_code(code: str) -> Kiosk:
    """The active kiosk showing this code now, or one step ago.

    The server is the only clock, so a code from the future is never valid.
    """
    code = "".join(str(code).split())
    if len(code) == 6 and code.isdigit():
        current = int(timezone.now().timestamp()) // STEP_SECONDS
        for kiosk in Kiosk.objects.filter(is_active=True):
            totp = _totp(kiosk)
            for step in range(current - DRIFT_STEPS, current + 1):
                if secrets.compare_digest(totp.at(step * STEP_SECONDS), code):
                    return kiosk
    raise InvalidKioskCode
