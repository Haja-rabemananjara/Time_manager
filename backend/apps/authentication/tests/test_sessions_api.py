from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.authentication.models import Session
from apps.users.tests.factories import UserFactory

pytestmark = pytest.mark.django_db
PASSWORD = "TestPass123!"
CHROME = "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36"
SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1"


def signed_in(user, agent=CHROME):
    """A client signed in from its own device, as the web app is."""
    tokens = (
        APIClient()
        .post(
            reverse("auth-login"),
            {"email": user.email, "password": PASSWORD},
            format="json",
            HTTP_USER_AGENT=agent,
        )
        .data
    )
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return client


def test_lists_my_devices_and_marks_this_one():
    user = UserFactory(password=PASSWORD)
    signed_in(user, SAFARI)
    client = signed_in(user)

    response = client.get(reverse("auth-sessions"))

    assert response.status_code == status.HTTP_200_OK
    devices = {row["device"]: row["current"] for row in response.data}
    assert devices == {"Chrome sur Windows": True, "Safari sur iPhone": False}


def test_hides_closed_sessions_others_and_old_ones():
    user = UserFactory(password=PASSWORD)
    client = signed_in(user)
    Session.objects.create(user=user, device="Firefox", revoked_at=timezone.now())
    old = Session.objects.create(user=user, device="Opera")
    Session.objects.filter(pk=old.pk).update(last_seen_at=timezone.now() - timedelta(days=8))
    signed_in(UserFactory(password=PASSWORD), SAFARI)

    response = client.get(reverse("auth-sessions"))

    assert [row["device"] for row in response.data] == ["Chrome sur Windows"]


def test_signs_out_another_device():
    user = UserFactory(password=PASSWORD)
    phone = signed_in(user, SAFARI)
    client = signed_in(user)
    other = Session.objects.get(device="Safari sur iPhone")

    response = client.delete(reverse("auth-session", args=[other.id]))

    assert response.status_code == status.HTTP_204_NO_CONTENT
    assert phone.get(reverse("auth-sessions")).status_code == status.HTTP_401_UNAUTHORIZED
    assert client.get(reverse("auth-sessions")).status_code == status.HTTP_200_OK


def change_password(client, old_password):
    return client.post(
        reverse("auth-change-password"),
        {"old_password": old_password, "new_password": "NewPass45678!"},
        format="json",
    )


def test_a_new_password_signs_out_the_other_devices():
    user, stranger = UserFactory(password=PASSWORD), UserFactory(password=PASSWORD)
    phone, client, elsewhere = signed_in(user, SAFARI), signed_in(user), signed_in(stranger)

    assert change_password(client, PASSWORD).status_code == status.HTTP_204_NO_CONTENT

    assert phone.get(reverse("auth-sessions")).status_code == status.HTTP_401_UNAUTHORIZED
    assert [row["current"] for row in client.get(reverse("auth-sessions")).data] == [True]
    assert elsewhere.get(reverse("auth-sessions")).status_code == status.HTTP_200_OK


def test_a_refused_password_change_signs_out_nobody():
    user = UserFactory(password=PASSWORD)
    phone, client = signed_in(user, SAFARI), signed_in(user)

    assert change_password(client, "WrongPass999!").status_code == status.HTTP_400_BAD_REQUEST

    assert phone.get(reverse("auth-sessions")).status_code == status.HTTP_200_OK

    
def test_cannot_touch_the_session_of_someone_else():
    stranger = UserFactory(password=PASSWORD)
    signed_in(stranger, SAFARI)
    client = signed_in(UserFactory(password=PASSWORD))
    theirs = Session.objects.get(user=stranger)

    response = client.delete(reverse("auth-session", args=[theirs.id]))

    assert response.status_code == status.HTTP_404_NOT_FOUND
    theirs.refresh_from_db()
    assert theirs.revoked_at is None


def test_signs_out_every_other_device():
    user = UserFactory(password=PASSWORD)
    signed_in(user, SAFARI)
    signed_in(user, SAFARI)
    client = signed_in(user)

    response = client.delete(reverse("auth-sessions-others"))

    assert response.data == {"closed": 2}
    assert [row["device"] for row in client.get(reverse("auth-sessions")).data] == [
        "Chrome sur Windows"
    ]


def test_without_a_session_every_device_is_signed_out():
    """An older token has no session of its own: nothing is kept."""
    user = UserFactory(password=PASSWORD)
    signed_in(user, SAFARI)
    client = APIClient()
    client.force_authenticate(user)

    response = client.delete(reverse("auth-sessions-others"))

    assert response.data == {"closed": 1}


def test_needs_to_be_signed_in():
    assert APIClient().get(reverse("auth-sessions")).status_code == status.HTTP_401_UNAUTHORIZED
