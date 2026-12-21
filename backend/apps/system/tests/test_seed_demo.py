from datetime import timedelta
from io import StringIO
from unittest.mock import patch

import pytest
from django.core.management import CommandError, call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.absences.models import Absence
from apps.audit.models import AuditLog
from apps.audit.services import ALLOWED_DETAILS
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports import alerts, compliance
from apps.schedules.models import Schedule
from apps.system import demo_data
from apps.system.selectors import legal_limits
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


def _hours_per_day(user):
    """Hours clocked per local day, as the compliance rules count them."""
    totals = {}
    for clock in Clock.objects.filter(user=user, clock_out__isnull=False):
        day = clock.clock_in.astimezone(LOCAL_TZ).date()
        spent = (clock.clock_out - clock.clock_in).total_seconds() / 3600
        totals[day] = round(totals.get(day, 0) + spent, 2)
    return totals


def _weekly_totals(hours):
    weeks = {}
    for day, spent in hours.items():
        monday = day - timedelta(days=day.weekday())
        weeks[monday] = round(weeks.get(monday, 0) + spent, 2)
    return weeks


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


def test_every_legal_rule_has_a_demo_case():
    """Quatre des cinq règles n'avaient aucun cas : l'écran restait vide.

    Quatre semaines, pas deux : le repos hebdomadaire ne se mesure que
    sur une semaine encadrée par des pointages, donc ni la première ni
    la dernière de l'historique.
    """
    call_command("seed_demo", "--users", "41", "--weeks", "4", stdout=StringIO())
    members = User.objects.filter(team_memberships__team=Team.objects.first())
    today = timezone.localdate()
    found = {alert["kind"] for alert in alerts.build(members, today - timedelta(days=27), today)}
    assert {
        compliance.Rule.DAILY_MAX,
        compliance.Rule.WEEKLY_MAX,
        compliance.Rule.DAILY_REST,
        compliance.Rule.WEEKLY_REST,
    } <= found


def test_the_weekly_cap_case_never_passes_the_daily_cap():
    """Sinon ce profil ferait doublon avec long_hours au lieu d'une règle à lui."""
    seed()
    user = demo_data.demo_users().get(email=demo_data.employee_email(14))
    hours = _hours_per_day(user)
    assert hours
    limits = legal_limits()
    assert max(hours.values()) <= limits.daily_max
    assert max(_weekly_totals(hours).values()) > limits.weekly_max


def test_the_weekend_case_works_both_weekend_days():
    """Travailler le samedi seul laisserait un repos de 40 h, donc conforme."""
    seed()
    user = demo_data.demo_users().get(email=demo_data.employee_email(16))
    worked = {day.weekday() for day in _hours_per_day(user)}
    assert {5, 6} <= worked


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


def test_seeding_fills_the_audit_log():
    """L'ecran d'audit a besoin de lignes a afficher."""
    output = seed()
    assert "audit" in output
    assert AuditLog.objects.exists()


def test_audit_lines_feed_the_three_server_filters():
    """L'ecran filtre par date, par acteur et par action."""
    seed()
    lines = AuditLog.objects.all()
    assert lines.values("actor").distinct().count() >= 2
    assert lines.values("action").distinct().count() >= 4
    moments = lines.values_list("occurred_at", flat=True)
    assert len({moment.date() for moment in moments}) >= 3


def test_audit_lines_are_spread_over_the_window():
    """Sinon la premiere page de l'ecran montre 25 lignes identiques."""
    seed()
    newest = AuditLog.objects.order_by("-occurred_at", "-id")
    page = list(newest.values_list("occurred_at", flat=True)[:25])
    assert len(set(page)) > 1


def test_audit_details_stay_inside_the_allow_list():
    """Le futur ecran n'a ainsi qu'un seul format a afficher."""
    seed()
    for entity_type, details in AuditLog.objects.values_list("entity_type", "details"):
        assert set(details) <= ALLOWED_DETAILS[entity_type]


def test_remote_decisions_are_journaled_by_day_not_by_slot():
    """Les deux creneaux d'un jour portent la meme decision."""
    seed()
    lines = AuditLog.objects.filter(
        action=AuditLog.Action.SCHEDULE_CHANGED,
        entity_type="Schedule",
    )
    assert lines.exists()
    decided = Schedule.objects.filter(pk__in=lines.values("entity_id")).values_list(
        "user_id", "date"
    )
    assert lines.count() == len(set(decided))


def test_a_single_team_run_has_no_reassignment_line():
    """Une seule equipe : personne n'a change de manager."""
    call_command("seed_demo", "--users", "3", "--weeks", "1", stdout=StringIO())
    reassigned = AuditLog.objects.filter(action=AuditLog.Action.TEAM_MANAGER_REASSIGNED)
    assert not reassigned.exists()


def test_reset_leaves_other_peoples_audit_lines_alone():
    real_user = UserFactory()
    line = AuditLog.objects.create(
        actor=real_user, action=AuditLog.Action.USER_UPDATED, entity_type="User"
    )
    seed()
    seed("--reset")
    assert AuditLog.objects.filter(pk=line.pk).exists()


def test_reset_purges_the_audit_lines_of_the_demo_accounts():
    """Leur actor est en PROTECT : sans la purge les comptes ne partent pas."""
    seed()
    before = set(AuditLog.objects.values_list("pk", flat=True))
    assert before
    seed("--reset")
    assert not AuditLog.objects.filter(pk__in=before).exists()
    assert demo_data.demo_users().count() == 41


def test_refused_outside_development(settings):
    settings.DEBUG = False
    with pytest.raises(CommandError, match="développement"):
        seed()
    assert not demo_data.demo_users().exists()


def test_a_database_on_another_host_is_refused(settings):
    """DEBUG ne couvre pas un .env resté branché sur une base partagée."""
    with (
        patch.dict(settings.DATABASES["default"], {"HOST": "pgbouncer"}),
        pytest.raises(CommandError, match="base distante"),
    ):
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
