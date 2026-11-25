from datetime import timedelta
from io import StringIO

import pytest
from django.core.management import CommandError, call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.absences.models import Absence
from apps.audit.models import AuditLog
from apps.clocks.models import Clock
from apps.reports import alerts, compliance
from apps.schedules.models import Schedule
from apps.system import demo_data
from apps.teams.models import Team
from apps.users.models import User, WorkContract
from apps.users.tests.factories import UserFactory

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def dev_mode(settings):
    settings.DEBUG = True
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def seed(*args):
    out = StringIO()
    call_command("seed_demo", "--users", "41", "--weeks", "2", *args, stdout=out)
    return out.getvalue()


def test_creates_accounts_teams_plannings_and_clocks():
    output = seed()
    assert "41 users" in output
    demo = demo_data.demo_users()
    assert demo.count() == 41
    assert demo.filter(role=User.Role.ADMIN).count() == 2
    assert demo.filter(role=User.Role.MANAGER).count() == 2
    assert Team.objects.count() == 2
    assert WorkContract.objects.filter(end_date__isnull=True).count() == 41
    assert Schedule.objects.filter(type=Schedule.Type.LEAVE).exists()
    assert Absence.objects.exists()
    assert Clock.objects.filter(status=Clock.Status.INCOMPLETE).exists()
    assert not Clock.objects.filter(status=Clock.Status.ACTIVE, clock_out__isnull=True).exists()


def test_pending_remote_requests_exist():
    """Le panneau des demandes doit avoir quelque chose à afficher."""
    seed()
    assert Schedule.objects.filter(remote_status=Schedule.RemoteStatus.PENDING).exists()


def test_past_remote_requests_are_left_unanswered():
    """L'alerte « demande en retard » a besoin d'un jour déjà passé."""
    seed()
    assert Schedule.objects.filter(
        remote_status=Schedule.RemoteStatus.PENDING,
        date__lt=timezone.localdate(),
    ).exists()


def test_every_alert_kind_has_a_demo_case():
    """Le panneau d'alertes doit pouvoir montrer chaque règle.

    Without this, a rule can be written, tested in isolation and still never
    appear on screen, because no demo account triggers it.
    """
    seed()
    members = User.objects.filter(team_memberships__team=Team.objects.first())
    today = timezone.localdate()
    kinds = {alert["kind"] for alert in alerts.build(members, today - timedelta(days=13), today)}
    assert {
        alerts.Kind.NO_CLOCK,
        alerts.Kind.OVER_CONTRACT,
        alerts.Kind.UNDER_CONTRACT,
        alerts.Kind.ABSENCE_RETURN,
        alerts.Kind.LATE_REMOTE,
        compliance.Rule.DAILY_MAX,
    } <= kinds


def test_managers_have_their_own_planning():
    """Un manager qui ouvre son planning ne doit pas voir une semaine vide."""
    seed()
    for manager in demo_data.demo_users().filter(role=User.Role.MANAGER):
        assert Schedule.objects.filter(user=manager).exists()
        assert Clock.objects.filter(user=manager).exists()


def test_managers_do_not_all_sit_in_the_office():
    """Les deux profils de manager servent, donc le planning montre deux cas."""
    seed()
    managers = demo_data.demo_users().filter(role=User.Role.MANAGER)
    modes = set(Schedule.objects.filter(user__in=managers).values_list("work_mode", flat=True))
    assert len(modes) == 2


def test_writes_the_account_list_for_the_load_test(tmp_path):
    """Locust lit ces adresses : il ne peut pas les reconstruire lui-même."""
    destination = tmp_path / "loadtests" / "accounts.txt"
    output = seed("--accounts-file", str(destination))
    written = destination.read_text(encoding="utf-8").split()
    assert "adresse(s) écrite(s)" in output
    assert written[0] == demo_data.employee_email(1)
    assert len(written) == demo_data.demo_users().filter(role=User.Role.EMPLOYEE).count()


def test_absence_reasons_are_varied():
    seed()
    assert Absence.objects.values("type").distinct().count() >= 2


def test_demo_accounts_can_log_in():
    seed()
    response = APIClient().post(
        "/api/v1/auth/login",
        {"email": demo_data.employee_email(5), "password": demo_data.DEMO_PASSWORD},
        format="json",
    )
    assert response.status_code == 200
    assert "access" in response.data


def test_running_twice_requires_reset():
    seed()
    with pytest.raises(CommandError, match="--reset"):
        seed()


def test_reset_replaces_demo_data_only():
    real_user = UserFactory()
    seed()
    output = seed("--reset")
    assert "supprimé" in output
    assert demo_data.demo_users().count() == 41
    assert User.objects.filter(pk=real_user.pk).exists()


def test_seeding_writes_nothing_to_the_audit_log():
    seed()
    assert not AuditLog.objects.exists()


def test_reset_leaves_other_peoples_audit_lines_alone():
    real_user = UserFactory()
    line = AuditLog.objects.create(
        actor=real_user, action=AuditLog.Action.USER_UPDATED, entity_type="User"
    )
    seed()
    seed("--reset")
    assert AuditLog.objects.filter(pk=line.pk).exists()


def test_reset_is_refused_when_a_demo_account_is_in_the_audit_log():
    """The log is append-only: the demo database must be recreated instead."""
    seed()
    demo_user = demo_data.demo_users().get(email=demo_data.employee_email(2))
    line = AuditLog.objects.create(
        actor=demo_user, action=AuditLog.Action.USER_UPDATED, entity_type="User"
    )
    with pytest.raises(CommandError, match="ajout seul"):
        seed("--reset")
    assert AuditLog.objects.filter(pk=line.pk).exists()
    assert demo_data.demo_users().count() == 41


def test_refused_outside_development(settings):
    settings.DEBUG = False
    with pytest.raises(CommandError, match="développement"):
        seed()
    assert not demo_data.demo_users().exists()


def test_needs_at_least_two_accounts():
    with pytest.raises(CommandError, match="au moins 2"):
        call_command("seed_demo", "--users", "1", stdout=StringIO())


def test_contract_history_is_kept_for_part_timers():
    """A closed 35 h line proves past reports use the hours of their time."""
    seed()
    assert WorkContract.objects.filter(end_date__isnull=False).exists()


def test_one_employee_has_no_schedule():
    """completeness_rate returns None for them: the interface must cope."""
    seed()
    user = demo_data.demo_users().get(email=demo_data.employee_email(8))
    assert not Schedule.objects.filter(user=user).exists()


def test_remote_days_are_spread_over_the_week():
    """Not everybody works from home on Friday."""
    seed()
    weekdays = {
        slot.date.weekday() for slot in Schedule.objects.filter(work_mode="remote").only("date")
    }
    assert len(weekdays) >= 3
