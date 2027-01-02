"""The invitation of a new person: a link to create a first password."""

import re
import time
from unittest.mock import patch

import pytest
from django.core import mail
from rest_framework.test import APIClient

from apps.notifications.models import Notification
from apps.users.models import User
from apps.users.services import create_user
from apps.users.tests.factories import AdminFactory, UserFactory

pytestmark = pytest.mark.django_db

RESET = "/api/v1/auth/reset-password"
CHOSEN = "Un-premier-secret-42"
HOUR = 3600


@pytest.fixture(autouse=True)
def _quiet():
    """The confirmation sent after the choice is covered by test_password_reset."""
    with patch("apps.authentication.password_reset.Thread"):
        yield


@pytest.fixture
def create(django_capture_on_commit_callbacks):
    def _create(**fields):
        with django_capture_on_commit_callbacks(execute=True):
            return create_user(
                actor=AdminFactory(),
                email="lea@primebank.com",
                first_name="Lea",
                last_name="Montgolfier",
                **fields,
            )

    return _create


def link():
    [message] = mail.outbox
    found = re.search(r"/nouveau-mot-de-passe\?invitation=1#([0-9a-f-]{36})\.(\S+)", message.body)
    return {"uid": found[1], "token": found[2]}


def choose(link, password=CHOSEN):
    return APIClient().post(RESET, {**link, "new_password": password}, format="json")


def test_a_new_person_creates_their_password_from_the_invitation(create):
    user = create()

    [message] = mail.outbox
    assert message.to == ["lea@primebank.com"]
    assert message.subject == "Bienvenue sur PrimeBank"
    assert "72 heures" in message.body
    assert "compte Microsoft" in message.body
    assert link()["token"] in message.alternatives[0][0]

    assert choose(link()).status_code == 204
    user.refresh_from_db()
    assert user.check_password(CHOSEN)


def test_the_link_is_never_stored_in_the_notification(create):
    notification = Notification.objects.get(user=create())
    assert notification.channels == ["in_app"]
    assert link()["token"] not in f"{notification.payload}{notification.body}"


def test_a_password_chosen_by_the_admin_sends_no_link(create):
    create(password=CHOSEN)
    [message] = mail.outbox
    assert "nouveau-mot-de-passe" not in f"{message.body}{message.alternatives[0][0]}"


def test_an_invitation_works_only_once(create):
    create()
    assert choose(link()).status_code == 204
    response = choose(link(), "Encore-un-autre-secret-7")
    assert response.status_code == 400
    assert response.data["error"]["code"] == "invalid_link"


@pytest.mark.parametrize(("hours", "expected"), [(71, 204), (73, 400)])
def test_an_invitation_lives_three_days(create, hours, expected):
    create()
    later = time.time() + hours * HOUR
    with patch("django.core.signing.time.time", return_value=later):
        assert choose(link()).status_code == expected


def test_the_invitation_of_someone_else_is_refused(create):
    create()
    other = UserFactory()
    assert choose({**link(), "uid": str(other.pk)}).status_code == 400


def test_a_changed_address_kills_the_invitation(create):
    user = create()
    User.objects.filter(pk=user.pk).update(email="autre@primebank.com")
    assert choose(link()).status_code == 400


def test_a_mail_server_down_does_not_lose_the_account(create):
    with patch("django.core.mail.EmailMultiAlternatives.send", side_effect=OSError):
        user = create()
    assert User.objects.filter(pk=user.pk).exists()
