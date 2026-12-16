import pytest
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from apps.authentication.models import Session
from apps.users.tests.factories import UserFactory

pytestmark = pytest.mark.django_db
PASSWORD = "TestPass123!"


def login(user):
    response = APIClient().post(
        reverse("auth-login"), {"email": user.email, "password": PASSWORD}, format="json"
    )
    return response.data


def refresh(token):
    return APIClient().post(reverse("auth-refresh"), {"refresh": token}, format="json")


def test_a_refresh_keeps_the_session_and_notes_its_use():
    user = UserFactory(password=PASSWORD)
    tokens = login(user)
    session = Session.objects.get(user=user)
    before = session.last_seen_at

    response = refresh(tokens["refresh"])

    assert response.status_code == status.HTTP_200_OK
    session.refresh_from_db()
    assert session.last_seen_at > before
    assert Session.objects.count() == 1


def test_a_closed_session_cannot_refresh():
    user = UserFactory(password=PASSWORD)
    tokens = login(user)
    Session.objects.update(revoked_at="2026-12-16T10:00:00Z")

    response = refresh(tokens["refresh"])

    assert response.status_code == status.HTTP_401_UNAUTHORIZED
    assert response.data["error"]["code"] == "session_closed"


def test_logout_closes_the_session():
    user = UserFactory(password=PASSWORD)
    tokens = login(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    client.post(reverse("auth-logout"), {"refresh": tokens["refresh"]}, format="json")

    assert Session.objects.get(user=user).revoked_at is not None


def test_a_session_closed_elsewhere_stops_at_once():
    user = UserFactory(password=PASSWORD)
    tokens = login(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    assert client.get("/api/v1/users/me/").status_code == status.HTTP_200_OK

    Session.objects.update(revoked_at="2026-12-16T10:00:00Z")

    response = client.get("/api/v1/users/me/")
    assert response.status_code == status.HTTP_401_UNAUTHORIZED
    assert response.data["error"]["code"] == "session_closed"
