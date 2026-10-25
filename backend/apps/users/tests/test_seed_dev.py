# pyright: reportAttributeAccessIssue=false

from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.clocks.models import Clock
from apps.schedules.models import Schedule
from apps.teams.models import Team
from apps.users.models import User, WorkContract

pytestmark = pytest.mark.django_db


def test_seed_creates_the_six_accounts(settings):
    settings.DEBUG = True
    call_command("seed_dev")
    assert User.objects.filter(email__endswith="@primebank.example").count() == 6
    assert Team.objects.filter(name__in=["Support", "Finance"]).count() == 2
    assert WorkContract.objects.count() == 3


def test_seed_is_idempotent(settings):
    settings.DEBUG = True
    call_command("seed_dev")
    call_command("seed_dev")
    assert User.objects.filter(email__endswith="@primebank.example").count() == 6
    # 3 employés * 5 jours * 4 semaines.
    assert Schedule.objects.count() == 60
    assert Clock.objects.count() == 51


def test_accounts_can_log_in(settings):
    settings.DEBUG = True
    call_command("seed_dev")
    user = User.objects.get(email="alice@primebank.example")
    assert user.check_password("PrimeBank2026!")


def test_data_is_imperfect_enough_to_show_kpis(settings):
    """Sans retards ni oublis, tous les KPI sortiraient à 100 %."""
    settings.DEBUG = True
    call_command("seed_dev")
    alice = User.objects.get(email="alice@primebank.example")
    bob = User.objects.get(email="bob@primebank.example")

    # Bob rate un vendredi par semaine : moins de pointages qu'Alice.
    assert Clock.objects.filter(user=bob).count() < Clock.objects.filter(user=alice).count()
    # Et il oublie de sortir une semaine sur deux.
    assert Clock.objects.filter(user=bob, clock_out__isnull=True).count() == 2
    assert Clock.objects.filter(user=alice, clock_out__isnull=True).count() == 0


def test_leave_week_is_planned_as_leave(settings):
    settings.DEBUG = True
    call_command("seed_dev")
    chloe = User.objects.get(email="chloe@primebank.example")
    # Une semaine complète de congés validés.
    assert Schedule.objects.filter(user=chloe, type=Schedule.Type.LEAVE).count() == 5


def test_refuses_to_run_without_debug(settings):
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("seed_dev")


def test_refuses_a_remote_database(settings):
    settings.DEBUG = True
    with patch.dict(settings.DATABASES["default"], {"HOST": "prod.example.com"}):
        with pytest.raises(CommandError):
            call_command("seed_dev")
