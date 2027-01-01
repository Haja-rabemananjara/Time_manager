# pyright: reportAttributeAccessIssue=false

from datetime import datetime
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.clocks.models import Clock, Kiosk
from apps.clocks.selectors import LOCAL_TZ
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


def _statuses_at(admin, moment):
    with patch("django.utils.timezone.now", return_value=moment):
        call_command("seed_presence_today")
        return _statuses(admin)


def test_some_people_have_already_left_in_the_afternoon(demo):
    assert "left" in _statuses_at(demo, datetime(2027, 1, 5, 15, 0, tzinfo=LOCAL_TZ))


def test_nobody_has_left_before_the_morning_is_over(demo):
    assert "left" not in _statuses_at(demo, datetime(2027, 1, 5, 9, 0, tzinfo=LOCAL_TZ))


def test_some_office_arrivals_are_scanned_at_the_demo_kiosk(demo):
    kiosk = Kiosk.objects.create(
        name="Accueil (démo)",
        location="Hall",
        totp_secret="x",
        device_key_hash="y",
        is_active=False,
    )
    _statuses_at(demo, datetime(2027, 1, 5, 15, 0, tzinfo=LOCAL_TZ))
    scanned = Clock.objects.filter(source=Clock.Source.QR)
    assert scanned.exists()
    assert set(scanned.values_list("kiosk", flat=True)) == {kiosk.pk}
    assert set(scanned.values_list("work_mode", flat=True)) == {"office"}
