import time
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from rest_framework import status
from rest_framework.test import APIClient

from apps.authentication import microsoft
from apps.authentication.microsoft import _jwks_client as real_jwks_client
from apps.users.tests.factories import ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/auth/microsoft"
CLIENT_ID = "primebank-app"
TENANT = "primebank-tenant"
# Stands for Microsoft's signing key: tokens are signed here, checked with its public half.
MICROSOFT_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture(autouse=True)
def entra(settings, monkeypatch):
    settings.AZURE_CLIENT_ID = CLIENT_ID
    settings.AZURE_TENANT_ID = TENANT
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    keys = SimpleNamespace(
        get_signing_key_from_jwt=lambda token: SimpleNamespace(key=MICROSOFT_KEY.public_key())
    )
    monkeypatch.setattr(microsoft, "_jwks_client", lambda tenant: keys)


def id_token(key=MICROSOFT_KEY, **claims):
    """An id_token as Microsoft would issue it; a claim set to None is left out."""
    now = int(time.time())
    payload = {
        "aud": CLIENT_ID,
        "iss": f"https://login.microsoftonline.com/{TENANT}/v2.0",
        "iat": now,
        "exp": now + 3600,
        "oid": "oid-lauren",
        "email": "lauren@primebank.com",
        **claims,
    }
    payload = {name: value for name, value in payload.items() if value is not None}
    return jwt.encode(payload, key, algorithm="RS256")


def sign_in(token):
    return APIClient().post(URL, {"id_token": token}, format="json")


def test_a_known_account_gets_a_session():
    user = ManagerFactory(email="lauren@primebank.com")

    response = sign_in(id_token())

    assert response.status_code == status.HTTP_200_OK
    claims = jwt.decode(response.data["access"], options={"verify_signature": False})
    assert claims["user_id"] == str(user.id)
    assert claims["role"] == "manager"
    assert "refresh" in response.data
    user.refresh_from_db()
    assert user.microsoft_id == "oid-lauren"


def test_the_next_sign_in_uses_the_same_microsoft_id():
    UserFactory(email="lauren@primebank.com", microsoft_id="oid-lauren")
    assert sign_in(id_token()).status_code == status.HTTP_200_OK


def test_the_email_case_does_not_matter():
    UserFactory(email="lauren@primebank.com")
    assert sign_in(id_token(email="Lauren@PrimeBank.com")).status_code == status.HTTP_200_OK


def test_without_email_the_sign_in_name_is_used():
    UserFactory(email="lauren@primebank.com")
    token = id_token(email=None, preferred_username="lauren@primebank.com")
    assert sign_in(token).status_code == status.HTTP_200_OK


def test_an_unknown_account_is_refused():
    response = sign_in(id_token())
    assert response.status_code == status.HTTP_401_UNAUTHORIZED
    assert response.data["error"]["message"] == "Ce compte Microsoft n'est pas autorisé."


def test_a_deactivated_account_is_refused():
    UserFactory(email="lauren@primebank.com", is_active=False)
    assert sign_in(id_token()).status_code == status.HTTP_401_UNAUTHORIZED


def test_an_account_tied_to_another_microsoft_id_is_refused():
    UserFactory(email="lauren@primebank.com", microsoft_id="oid-someone-else")
    assert sign_in(id_token()).status_code == status.HTTP_401_UNAUTHORIZED


def test_a_microsoft_id_already_tied_to_another_account_is_refused():
    UserFactory(email="old.address@primebank.com", microsoft_id="oid-lauren")
    user = UserFactory(email="lauren@primebank.com")

    assert sign_in(id_token()).status_code == status.HTTP_401_UNAUTHORIZED
    user.refresh_from_db()
    assert user.microsoft_id is None


@pytest.mark.parametrize(
    "claims",
    [
        {"aud": "another-app"},
        {"iss": "https://login.microsoftonline.com/another-tenant/v2.0"},
        {"exp": int(time.time()) - 60},
        {"oid": None},
    ],
    ids=["other app", "other tenant", "expired", "no microsoft id"],
)
def test_a_token_not_meant_for_us_is_refused(claims):
    UserFactory(email="lauren@primebank.com")
    assert sign_in(id_token(**claims)).status_code == status.HTTP_401_UNAUTHORIZED


def test_a_token_not_signed_by_microsoft_is_refused():
    UserFactory(email="lauren@primebank.com")
    forger = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    assert sign_in(id_token(key=forger)).status_code == status.HTTP_401_UNAUTHORIZED


def test_the_token_is_required():
    response = APIClient().post(URL, {}, format="json")
    assert response.status_code == status.HTTP_400_BAD_REQUEST


def test_sign_in_is_off_until_configured(settings):
    settings.AZURE_CLIENT_ID = ""
    response = sign_in(id_token())
    assert response.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert response.data["error"]["code"] == "microsoft_login_disabled"


def test_keys_are_read_from_the_tenant():
    client = real_jwks_client("primebank-tenant")
    assert client.uri == "https://login.microsoftonline.com/primebank-tenant/discovery/v2.0/keys"
    assert real_jwks_client("primebank-tenant") is client
