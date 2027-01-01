import re
from datetime import datetime, timedelta
from unittest.mock import patch

import pytest
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.core import mail
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.authentication.models import Session
from apps.users.tests.factories import UserFactory

pytestmark = pytest.mark.django_db

FORGOT = "/api/v1/auth/forgot-password"
RESET = "/api/v1/auth/reset-password"
NEW_PASSWORD = "Un-nouveau-secret-42"


class SameThread:
    """Sends at once, so a test can read the mailbox."""

    def __init__(self, target, args):
        self.run = lambda: target(*args)

    def start(self):
        self.run()


@pytest.fixture(autouse=True)
def _no_background():
    cache.clear()
    with patch("apps.authentication.password_reset.Thread", SameThread):
        yield


@pytest.fixture
def user():
    return UserFactory(email="lea@primebank.com", first_name="Lea", last_name="Montgolfier")


def ask(email="lea@primebank.com"):
    return APIClient().post(FORGOT, {"email": email}, format="json")


def link_of(message):
    found = re.search(r"/nouveau-mot-de-passe#([0-9a-f-]{36})\.(\S+)", message.body)
    return {"uid": found[1], "token": found[2]}


def reset(link, password=NEW_PASSWORD):
    return APIClient().post(RESET, {**link, "new_password": password}, format="json")


def test_the_link_changes_the_password_and_signs_out_every_device(user):
    session = Session.objects.create(user=user, device="Chrome sur Windows")

    assert ask().status_code == 204
    assert mail.outbox[0].to == ["lea@primebank.com"]
    assert "30 minutes" in mail.outbox[0].body
    assert reset(link_of(mail.outbox[0])).status_code == 204

    user.refresh_from_db()
    session.refresh_from_db()
    assert user.check_password(NEW_PASSWORD)
    assert session.revoked_at is not None
    assert mail.outbox[1].subject == "Votre mot de passe a été modifié"


def test_a_link_works_only_once_and_kills_the_others(user):
    ask()
    ask()
    first, second = (link_of(message) for message in mail.outbox)
    assert reset(first).status_code == 204

    for link in (first, second):
        response = reset(link, "Encore-un-autre-secret-7")
        assert response.status_code == 400
        assert response.data["error"]["code"] == "invalid_link"


@pytest.mark.parametrize(("minutes", "expected"), [(29, 204), (31, 400)])
def test_a_link_lives_thirty_minutes(user, minutes, expected):
    ask()
    later = datetime.now() + timedelta(minutes=minutes)
    with patch.object(PasswordResetTokenGenerator, "_now", return_value=later):
        assert reset(link_of(mail.outbox[0])).status_code == expected


def test_the_answer_never_says_who_has_an_account(user):
    UserFactory(email="parti@primebank.com", is_active=False)

    assert ask("personne@primebank.com").status_code == 204
    assert ask("parti@primebank.com").status_code == 204
    assert mail.outbox == []


def test_the_address_is_found_whatever_the_case(user):
    ask("LEA@PrimeBank.com")
    assert len(mail.outbox) == 1


def test_an_account_deactivated_meanwhile_is_refused(user):
    ask()
    user.is_active = False
    user.save()
    assert reset(link_of(mail.outbox[0])).status_code == 400


def test_the_link_of_someone_else_is_refused(user):
    ask()
    other = UserFactory()
    link = {**link_of(mail.outbox[0]), "uid": str(other.pk)}
    assert reset(link).data["error"]["code"] == "invalid_link"


@pytest.mark.parametrize("password", ["court", "123456789012345", "lea.montgolfier"])
def test_a_weak_password_is_refused_and_the_link_still_works(user, password):
    ask()
    link = link_of(mail.outbox[0])

    response = reset(link, password)
    assert response.status_code == 400
    assert response.data["error"]["code"] == "invalid"
    assert reset(link).status_code == 204


def test_three_requests_an_hour_for_one_address(user):
    assert [ask().status_code for _ in range(4)] == [204, 204, 204, 429]
    assert ask("LEA@primebank.com").status_code == 429
    assert ask("autre@primebank.com").status_code == 204


def test_a_mail_server_down_does_not_break_the_page(user):
    with patch("django.core.mail.EmailMultiAlternatives.send", side_effect=OSError):
        assert ask().status_code == 204
