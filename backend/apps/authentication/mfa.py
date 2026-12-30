"""Two-step sign-in with an authenticator app (TOTP, RFC 6238).

The secret is stored encrypted: unlike a password it cannot be hashed, since
the server needs it to compute the expected code. Recovery codes are random
and long, so a plain SHA-256 is enough to keep them unreadable.
"""

import base64
import hashlib
import secrets

import pyotp
from cryptography.fernet import Fernet
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed, ValidationError

from apps.audit.services import record
from apps.notifications.services import notify

from .models import RecoveryCode, TotpDevice

ISSUER = "Time Manager"
STEP_SECONDS = 30
DRIFT_STEPS = 1
RECOVERY_COUNT = 8
RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
TOKEN_SALT = "apps.authentication.mfa.login"
TOKEN_MAX_AGE = 300

INVALID_CODE = "Code invalide ou expiré."


class LoginTokenInvalid(AuthenticationFailed):
    default_detail = "Étape de connexion expirée. Reconnectez-vous."
    default_code = "mfa_token_invalid"


def _fernet() -> Fernet:
    """The configured key, or one derived from SECRET_KEY outside production."""
    key = settings.MFA_ENCRYPTION_KEY
    if not key:
        digest = hashlib.sha256(settings.SECRET_KEY.encode()).digest()
        key = base64.urlsafe_b64encode(digest).decode()
    return Fernet(key)


def _encrypt(secret: str) -> str:
    return _fernet().encrypt(secret.encode()).decode()


def _decrypt(token: str) -> str:
    return _fernet().decrypt(token.encode()).decode()


def _hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def _normalize(code: str) -> str:
    return "".join(code.split()).replace("-", "").lower()


def _audit(user, change: str) -> None:
    record(
        actor=user,
        action="mfa_changed",
        entity_type="Mfa",
        entity_id=user.pk,
        details={"change": change},
    )


def is_enabled(user) -> bool:
    """True once the user has confirmed an authenticator app."""
    return TotpDevice.objects.filter(user=user, confirmed_at__isnull=False).exists()


def recovery_codes_left(user) -> int:
    return RecoveryCode.objects.filter(user=user, used_at__isnull=True).count()


def start_setup(user) -> str:
    """A new secret, not active yet: returns the address the QR code shows."""
    if is_enabled(user):
        raise ValidationError({"detail": "La double authentification est déjà activée."})
    secret = pyotp.random_base32()
    TotpDevice.objects.update_or_create(
        user=user,
        defaults={"encrypted_secret": _encrypt(secret), "last_used_step": None},
    )
    return pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name=ISSUER)


def _accept_totp(device: TotpDevice, code: str) -> bool:
    """Checks a 6-digit code once: a step already used is refused (no replay)."""
    if not (len(code) == 6 and code.isdigit()):
        return False
    totp = pyotp.TOTP(_decrypt(device.encrypted_secret))
    current = int(timezone.now().timestamp()) // STEP_SECONDS
    for step in range(current - DRIFT_STEPS, current + DRIFT_STEPS + 1):
        if device.last_used_step is not None and step <= device.last_used_step:
            continue
        if secrets.compare_digest(totp.at(step * STEP_SECONDS), code):
            device.last_used_step = step
            device.save(update_fields=["last_used_step"])
            return True
    return False


def _new_recovery_codes(user) -> list[str]:
    """Replaces every recovery code; the plain codes are shown once, never stored."""
    RecoveryCode.objects.filter(user=user).delete()
    codes = []
    for _ in range(RECOVERY_COUNT):
        raw = "".join(secrets.choice(RECOVERY_ALPHABET) for _ in range(10))
        codes.append(f"{raw[:4]}-{raw[4:]}")
    RecoveryCode.objects.bulk_create(
        RecoveryCode(user=user, code_hash=_hash(_normalize(code))) for code in codes
    )
    return codes


@transaction.atomic
def confirm_setup(user, code: str) -> list[str]:
    """Activates the app once it gives a right code; returns the recovery codes."""
    device = (
        TotpDevice.objects.select_for_update().filter(user=user, confirmed_at__isnull=True).first()
    )
    if device is None:
        raise ValidationError({"detail": "Aucune activation en cours."})
    if not _accept_totp(device, _normalize(code)):
        raise ValidationError({"code": INVALID_CODE})
    device.confirmed_at = timezone.now()
    device.save(update_fields=["confirmed_at"])
    codes = _new_recovery_codes(user)
    _audit(user, "enabled")
    notify(user, "mfa_enabled")
    return codes


def _use_recovery_code(user, code: str) -> bool:
    used = RecoveryCode.objects.filter(
        user=user, code_hash=_hash(code), used_at__isnull=True
    ).update(used_at=timezone.now())
    if not used:
        return False
    _audit(user, "recovery_code_used")
    notify(user, "mfa_recovery_code_used", {"left": recovery_codes_left(user)})
    return True


@transaction.atomic
def check_code(user, code: str) -> bool:
    """A code from the app, or else an unused recovery code."""
    device = (
        TotpDevice.objects.select_for_update().filter(user=user, confirmed_at__isnull=False).first()
    )
    if device is None:
        return False
    code = _normalize(code)
    return _accept_totp(device, code) or _use_recovery_code(user, code)


@transaction.atomic
def regenerate_recovery_codes(user, code: str) -> list[str]:
    if not check_code(user, code):
        raise ValidationError({"code": INVALID_CODE})
    return _new_recovery_codes(user)


@transaction.atomic
def disable(user, password: str, code: str) -> None:
    """Needs the password and a code: an open session alone is not enough."""
    if not user.check_password(password):
        raise ValidationError({"password": "Mot de passe incorrect."})
    if not check_code(user, code):
        raise ValidationError({"code": INVALID_CODE})
    TotpDevice.objects.filter(user=user).delete()
    RecoveryCode.objects.filter(user=user).delete()
    _audit(user, "disabled")
    notify(user, "mfa_disabled")


def issue_login_token(user) -> str:
    """Proof that the password was right, valid a few minutes, for the second step."""
    return signing.dumps({"uid": str(user.pk)}, salt=TOKEN_SALT)


def login_token_uid(token: str) -> str | None:
    try:
        return signing.loads(token, salt=TOKEN_SALT, max_age=TOKEN_MAX_AGE)["uid"]
    except (signing.BadSignature, KeyError, TypeError):
        return None


def user_for_login_token(token: str):
    uid = login_token_uid(token)
    user = get_user_model().objects.filter(pk=uid, is_active=True).first() if uid else None
    if user is None:
        raise LoginTokenInvalid
    return user
