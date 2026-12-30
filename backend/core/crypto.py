"""Encryption for secrets the server must read back, such as TOTP seeds.

A password is hashed because it is only compared. A TOTP seed is needed in
clear to compute the expected code, so it is encrypted instead.
"""

import base64
import hashlib

from cryptography.fernet import Fernet
from django.conf import settings


def _fernet() -> Fernet:
    """The configured key, or one derived from SECRET_KEY outside production."""
    key = settings.MFA_ENCRYPTION_KEY
    if not key:
        digest = hashlib.sha256(settings.SECRET_KEY.encode()).digest()
        key = base64.urlsafe_b64encode(digest).decode()
    return Fernet(key)


def encrypt(secret: str) -> str:
    return _fernet().encrypt(secret.encode()).decode()


def decrypt(token: str) -> str:
    return _fernet().decrypt(token.encode()).decode()
