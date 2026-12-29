import io
import json
import time
import urllib.request
from urllib.error import URLError

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm
from rest_framework import status
from rest_framework.test import APIClient

from apps.authentication import microsoft
from apps.authentication.models import Session
from apps.users.models import User
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/auth/microsoft"
CLIENT_ID = "primebank-app"
TENANT = "primebank-tenant"
JWKS_URL = f"https://login.microsoftonline.com/{TENANT}/discovery/v2.0/keys"
# Stands for Microsoft's signing key: tokens are signed here, checked with its public half.
MICROSOFT_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
KEY_ID = "microsoft-key-1"


class FakeMicrosoft:
    """Answers the JWKS request PyJWT sends with urllib, so no test goes online.

    PyJWT fetches the keys with urllib, not requests or httpx: `responses` and
    `httpx_mock` cannot catch that call, so the urllib opener is replaced.
    """

    def __init__(self):
        jwk = RSAAlgorithm.to_jwk(MICROSOFT_KEY.public_key(), as_dict=True)
        self.jwks = {"keys": [{**jwk, "kid": KEY_ID, "use": "sig", "alg": "RS256"}]}
        self.down = False
        self.urls = []

    def build_opener(self, *handlers):
        return self

    def open(self, request, timeout=None):
        self.urls.append(request.full_url)
        if self.down:
            raise URLError("Microsoft is down")
        return io.BytesIO(json.dumps(self.jwks).encode())


@pytest.fixture(autouse=True)
def entra(settings, monkeypatch):
    settings.AZURE_CLIENT_ID = CLIENT_ID
    settings.AZURE_TENANT_ID = TENANT
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    microsoft._jwks_client.cache_clear()
    fake = FakeMicrosoft()
    monkeypatch.setattr(urllib.request, "build_opener", fake.build_opener)
    yield fake
    microsoft._jwks_client.cache_clear()


def id_token(key=MICROSOFT_KEY, kid=KEY_ID, **claims):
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
    return jwt.encode(payload, key, algorithm="RS256", headers={"kid": kid})


def sign_in(token):
    return APIClient().post(URL, {"id_token": token}, format="json")


def role_in(response):
    """The role carried by the access token, which the web app relies on."""
    return jwt.decode(response.data["access"], options={"verify_signature": False})["role"]


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def test_a_known_account_gets_a_session(entra):
    user = ManagerFactory(email="lauren@primebank.com")

    response = sign_in(id_token())

    assert entra.urls == [JWKS_URL]
    assert response.status_code == status.HTTP_200_OK
    claims = jwt.decode(response.data["access"], options={"verify_signature": False})
    assert claims["user_id"] == str(user.id)
    assert claims["role"] == "manager"
    assert claims["sid"] == str(Session.objects.get(user=user).id)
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


def test_a_key_microsoft_does_not_publish_is_refused():
    UserFactory(email="lauren@primebank.com")
    forger = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    token = id_token(key=forger, kid="unknown-key")
    assert sign_in(token).status_code == status.HTTP_401_UNAUTHORIZED


def test_the_keys_are_fetched_once(entra):
    UserFactory(email="lauren@primebank.com")
    sign_in(id_token())
    sign_in(id_token())
    assert entra.urls == [JWKS_URL]


@pytest.fixture
def clock(monkeypatch):
    """The clock PyJWT's key cache reads, moved by hand (in seconds)."""
    now = [time.monotonic()]
    monkeypatch.setattr(time, "monotonic", lambda: now[0])
    return now


def test_the_keys_are_kept_for_a_day(entra, clock):
    UserFactory(email="lauren@primebank.com")
    for _ in range(24):
        assert sign_in(id_token()).status_code == status.HTTP_200_OK
        clock[0] += 59 * 60
    assert entra.urls == [JWKS_URL]
    clock[0] += 60 * 60
    sign_in(id_token())
    assert entra.urls == [JWKS_URL, JWKS_URL]


def test_a_new_microsoft_key_is_fetched_at_once(entra, clock):
    UserFactory(email="lauren@primebank.com")
    sign_in(id_token())
    new_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = RSAAlgorithm.to_jwk(new_key.public_key(), as_dict=True)
    entra.jwks["keys"].append({**jwk, "kid": "microsoft-key-2", "use": "sig", "alg": "RS256"})
    clock[0] += 60

    response = sign_in(id_token(key=new_key, kid="microsoft-key-2"))

    assert response.status_code == status.HTTP_200_OK
    assert entra.urls == [JWKS_URL, JWKS_URL]


def test_microsoft_out_of_reach_is_a_503(entra):
    UserFactory(email="lauren@primebank.com")
    entra.down = True
    response = sign_in(id_token())
    assert response.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert response.data["error"]["code"] == "microsoft_unreachable"


def test_the_token_is_required():
    response = APIClient().post(URL, {}, format="json")
    assert response.status_code == status.HTTP_400_BAD_REQUEST


def test_sign_in_is_off_until_configured(settings):
    settings.AZURE_CLIENT_ID = ""
    response = sign_in(id_token())
    assert response.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert response.data["error"]["code"] == "microsoft_login_disabled"


# Role at the first Microsoft sign-in: employee by default, changed by an admin only.


def test_an_account_registered_without_a_role_signs_in_as_employee():
    payload = {"email": "lauren@primebank.com", "first_name": "Lauren", "last_name": "Martin"}
    created = client_for(ManagerFactory()).post("/api/v1/users/", payload, format="json")
    assert created.status_code == status.HTTP_201_CREATED

    response = sign_in(id_token())

    assert response.status_code == status.HTTP_200_OK
    assert role_in(response) == "employee"
    user = User.objects.get(email="lauren@primebank.com")
    assert user.role == User.Role.EMPLOYEE
    assert user.microsoft_id == "oid-lauren"


def test_a_role_sent_by_microsoft_is_ignored():
    user = UserFactory(email="lauren@primebank.com")

    response = sign_in(id_token(role="admin", roles=["admin"]))

    assert role_in(response) == "employee"
    user.refresh_from_db()
    assert user.role == User.Role.EMPLOYEE


def test_the_role_given_by_an_admin_survives_the_next_sign_in():
    user = UserFactory(email="lauren@primebank.com")
    assert role_in(sign_in(id_token())) == "employee"

    changed = client_for(AdminFactory()).patch(
        f"/api/v1/users/{user.id}/", {"role": "manager"}, format="json"
    )

    assert changed.status_code == status.HTTP_200_OK
    assert role_in(sign_in(id_token())) == "manager"


def test_an_employee_signed_in_with_microsoft_cannot_change_their_role():
    user = UserFactory(email="lauren@primebank.com")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {sign_in(id_token()).data['access']}")

    profile = client.patch(f"/api/v1/users/{user.id}/", {"role": "admin"}, format="json")
    administration = client.patch(
        f"/api/v1/admin/users/{user.id}/role", {"role": "admin"}, format="json"
    )

    assert profile.status_code == status.HTTP_400_BAD_REQUEST
    assert administration.status_code == status.HTTP_403_FORBIDDEN
    user.refresh_from_db()
    assert user.role == User.Role.EMPLOYEE
