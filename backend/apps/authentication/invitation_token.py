"""The single-use token of an invitation link.

Nothing is stored. Django's reset tokens all share one short life, so this one
is signed apart, with its own. It carries a fingerprint of the password and of
the address: once either changes, the link is dead.
"""

from django.conf import settings
from django.core import signing
from django.utils.crypto import constant_time_compare, salted_hmac

SALT = "apps.authentication.invitation"


def _fingerprint(user) -> str:
    return salted_hmac(
        SALT, f"{user.pk}{user.password}{user.email}", algorithm="sha256"
    ).hexdigest()


def make_token(user) -> str:
    return signing.dumps(_fingerprint(user), salt=SALT)


def check_token(user, token: str) -> bool:
    try:
        signed = signing.loads(token, salt=SALT, max_age=settings.INVITATION_TIMEOUT)
    except signing.BadSignature:  # an expired token too
        return False
    return constant_time_compare(signed, _fingerprint(user))
