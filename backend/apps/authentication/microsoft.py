"""Sign-in with Microsoft Entra ID.

The browser gets an id_token from Microsoft (MSAL). The backend checks that
Microsoft signed it for our application and our tenant, then opens a session
for the active PrimeBank account that has the same email.
"""

from functools import lru_cache

import jwt
from django.conf import settings
from rest_framework import status
from rest_framework.exceptions import APIException, AuthenticationFailed

from apps.users.models import User

REFUSED = "Ce compte Microsoft n'est pas autorisé."


class MicrosoftLoginDisabled(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "La connexion Microsoft n'est pas configurée."
    default_code = "microsoft_login_disabled"


class MicrosoftUnreachable(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "Microsoft ne répond pas. Réessayez dans un instant."
    default_code = "microsoft_unreachable"


@lru_cache
def _jwks_client(tenant: str) -> jwt.PyJWKClient:
    """Public keys of the tenant, fetched once and then kept in memory."""
    return jwt.PyJWKClient(f"https://login.microsoftonline.com/{tenant}/discovery/v2.0/keys")


def verify_id_token(id_token: str) -> dict:
    """Claims of an id_token signed by Microsoft for this app and tenant."""
    client_id, tenant = settings.AZURE_CLIENT_ID, settings.AZURE_TENANT_ID
    if not client_id or not tenant:
        raise MicrosoftLoginDisabled()
    try:
        key = _jwks_client(tenant).get_signing_key_from_jwt(id_token).key
        return jwt.decode(
            id_token,
            key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=f"https://login.microsoftonline.com/{tenant}/v2.0",
            options={"require": ["exp", "iat", "aud", "iss", "oid"]},
        )
    except jwt.PyJWKClientConnectionError as exc:
        raise MicrosoftUnreachable() from exc
    except jwt.PyJWTError as exc:
        raise AuthenticationFailed(REFUSED) from exc


def user_for(claims: dict) -> User:
    """The active account with the token's email.

    The first sign-in ties the Microsoft id to the account; afterwards only
    that Microsoft id can open it.
    """
    email = claims.get("email") or claims.get("preferred_username") or ""
    oid = claims["oid"]
    user = User.objects.filter(email__iexact=email, is_active=True).first()
    if user is None or user.microsoft_id not in (None, oid):
        raise AuthenticationFailed(REFUSED)
    if user.microsoft_id is None:
        if User.objects.filter(microsoft_id=oid).exists():
            raise AuthenticationFailed(REFUSED)
        user.microsoft_id = oid
        user.save(update_fields=["microsoft_id"])
    return user
