# pyright: reportAttributeAccessIssue=false

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.presence.selectors import presence_for
from apps.users.models import User

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _a_workday(monkeypatch):
    """Nobody is "absent" on a weekend or a public holiday."""
    monkeypatch.setattr("apps.presence.selectors.is_workday", lambda day: True)


@pytest.fixture
def demo(settings):
    settings.DEBUG = True
    admin = User.objects.create_user(
        email="admin001@demoprimebank.test", password="x", role=User.Role.ADMIN
    )
    for index in range(60):
        User.objects.create_user(
            email=f"emp{index:03}@demoprimebank.test",
            password="x",
            first_name="Emp",
            last_name=str(index),
            role=User.Role.EMPLOYEE,
        )
    return admin


def _statuses(admin):
    return {entry["status"] for entry in presence_for(admin) if entry["role"] != "admin"}


def test_gives_a_mix_of_statuses(demo):
    call_command("seed_presence_today")
    assert {"office", "remote", "leave", "absent"} <= _statuses(demo)


def test_is_idempotent(demo):
    call_command("seed_presence_today")
    first = [entry["status"] for entry in presence_for(demo)]
    call_command("seed_presence_today")
    assert [entry["status"] for entry in presence_for(demo)] == first


def test_reset_brings_everyone_back_to_absent(demo):
    call_command("seed_presence_today")
    call_command("seed_presence_today", "--reset")
    assert _statuses(demo) == {"absent"}


def test_refuses_without_debug(settings):
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("seed_presence_today")


def test_refuses_a_non_local_database_host(demo, settings, monkeypatch):
    monkeypatch.setitem(settings.DATABASES["default"], "HOST", "db.production.example")
    with pytest.raises(CommandError, match="refuses to run against host"):
        call_command("seed_presence_today")


def test_needs_an_admin_to_sign_the_absences(demo):
    User.objects.filter(role=User.Role.ADMIN).delete()
    with pytest.raises(CommandError, match="No admin account"):
        call_command("seed_presence_today")
