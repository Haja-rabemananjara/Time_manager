from datetime import date, datetime, timedelta
from io import StringIO
from unittest.mock import patch

import pytest
from django.core.management import CommandError, call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.absences.models import Absence, LeaveRequest
from apps.audit.models import AuditLog
from apps.audit.services import ALLOWED_DETAILS
from apps.clocks.models import Clock, Kiosk
from apps.clocks.selectors import LOCAL_TZ
from apps.corrections.models import CorrectionRequest
from apps.reports import alerts, compliance
from apps.schedules.models import Schedule, WorkMode
from apps.system import demo_data
from apps.system.selectors import legal_limits
from apps.teams.models import Team
from apps.users.models import User, WorkContract
from apps.users.tests.factories import ManagerFactory, UserFactory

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


def _seed_four_weeks(*args):
    call_command("seed_demo", "--users", "41", "--weeks", "4", *args, stdout=StringIO())


def _local_days(clocks):
    return {clock.clock_in.astimezone(LOCAL_TZ).date() for clock in clocks}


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


def test_day_type_follows_the_reason_of_the_day():
    """Sick leave, paid leave, training and plain work each keep their own type."""
    day = timezone.localdate()
    assert demo_data._day_type(day, Absence.Type.SICK, {day}, set()) == Schedule.Type.SICK
    assert demo_data._day_type(day, Absence.Type.RTT, {day}, set()) == Schedule.Type.LEAVE
    assert demo_data._day_type(day, None, set(), {day}) == Schedule.Type.TRAINING
    assert demo_data._day_type(day, None, set(), set()) == Schedule.Type.WORK


def test_sick_absences_never_show_as_paid_leave():
    """The planning must not read a sick leave as holidays."""
    seed()
    for absence in Absence.objects.filter(type=Absence.Type.SICK):
        slots = Schedule.objects.filter(
            user=absence.user, date__range=(absence.start_date, absence.end_date)
        )
        assert not slots.filter(type=Schedule.Type.LEAVE).exists()


def test_unexcused_days_are_planned_but_never_clocked():
    """A hole in the week with no absence behind it."""
    seed()
    user = demo_data.demo_users().get(email=demo_data.employee_email(17))
    planned = set(
        Schedule.objects.filter(
            user=user, type=Schedule.Type.WORK, date__lt=timezone.localdate()
        ).values_list("date", flat=True)
    )
    missing = planned - _local_days(Clock.objects.filter(user=user))
    assert len(missing) == 2
    for day in missing:
        assert not Absence.objects.filter(
            user=user, start_date__lte=day, end_date__gte=day
        ).exists()


def test_the_trainee_clocks_in_on_training_days():
    """Training is work time: without clocks the balance would lose a day."""
    seed()
    user = demo_data.demo_users().get(email=demo_data.employee_email(18))
    today = timezone.localdate()
    training = Schedule.objects.filter(user=user, type=Schedule.Type.TRAINING)
    past = set(training.filter(date__lt=today).values_list("date", flat=True))
    assert past
    assert past <= _local_days(Clock.objects.filter(user=user))
    assert training.filter(date__gte=today).exists()
    assert not training.exclude(work_mode=WorkMode.OFFICE).exists()


def test_the_forgetful_case_shows_every_correction_stage():
    """One clock still to fix, then pending, approved and rejected requests."""
    _seed_four_weeks()
    user = demo_data.demo_users().get(email=demo_data.employee_email(6))
    requests = CorrectionRequest.objects.filter(requester=user)
    assert set(requests.values_list("status", flat=True)) == {
        CorrectionRequest.Status.PENDING,
        CorrectionRequest.Status.APPROVED,
        CorrectionRequest.Status.REJECTED,
    }
    newest = Clock.objects.filter(user=user, needs_review=True).order_by("-clock_in").first()
    assert newest.status == Clock.Status.INCOMPLETE
    assert not requests.filter(original_clock=newest).exists()


def test_an_approved_correction_replaces_the_forgotten_clock():
    """Same shape as replace_clock: the original is flagged, never edited."""
    _seed_four_weeks()
    approved = CorrectionRequest.objects.filter(status=CorrectionRequest.Status.APPROVED)
    assert approved.exists()
    for request in approved.select_related("original_clock", "resulting_clock"):
        assert request.original_clock.status == Clock.Status.SUPERSEDED
        assert request.original_clock.clock_out is None
        assert request.resulting_clock.replaces_id == request.original_clock_id
        assert request.resulting_clock.clock_out == request.proposed_clock_out
        assert request.reviewer_id not in (None, request.requester_id)


def test_correction_requests_keep_their_own_dates():
    """Asked the day after the forgotten clock, decided later, never in the future."""
    _seed_four_weeks()
    now = timezone.now()
    requests = CorrectionRequest.objects.all()
    assert requests.filter(created_at__lt=now - timedelta(days=2)).exists()
    for request in requests:
        assert request.proposed_clock_in < request.created_at <= now
        if request.decided_at is not None:
            assert request.created_at <= request.decided_at <= now


def test_forgotten_clocks_and_decisions_are_journaled():
    """The audit screen shows the night job and the managers' decisions."""
    _seed_four_weeks()
    marked = AuditLog.objects.filter(action=AuditLog.Action.CLOCK_MARKED_INCOMPLETE)
    assert marked.count() == Clock.objects.filter(needs_review=True).count()
    assert not marked.filter(actor__isnull=False).exists()
    decided = AuditLog.objects.filter(action=AuditLog.Action.CORRECTION_DECIDED)
    assert (
        decided.count()
        == CorrectionRequest.objects.exclude(status=CorrectionRequest.Status.PENDING).count()
    )
    assert not AuditLog.objects.filter(occurred_at__gt=timezone.now()).exists()


def test_reset_removes_corrected_clocks_and_their_system_lines():
    """Replaced clocks go first, and the night job lines of real people stay."""
    real_user = UserFactory()
    line = AuditLog.objects.create(
        actor=None,
        action=AuditLog.Action.CLOCK_MARKED_INCOMPLETE,
        entity_type="Clock",
        details={"user": str(real_user.pk)},
    )
    _seed_four_weeks()
    _seed_four_weeks("--reset")
    marked = AuditLog.objects.filter(action=AuditLog.Action.CLOCK_MARKED_INCOMPLETE)
    assert marked.filter(pk=line.pk).exists()
    assert marked.count() == Clock.objects.filter(needs_review=True).count() + 1


def test_reset_removes_a_demo_team_handed_to_a_real_manager():
    """A demo team given to a real account must not block the next seed."""
    real_manager = ManagerFactory()
    seed()
    Team.objects.filter(name=f"{demo_data.TEAM_PREFIX} 01").update(manager=real_manager)
    seed("--reset")
    team = Team.objects.get(name=f"{demo_data.TEAM_PREFIX} 01")
    assert team.manager.email.endswith(f"@{demo_data.DEMO_DOMAIN}")
    assert User.objects.filter(pk=real_manager.pk).exists()


# --- History window, kiosks, leave requests, --extend -----------------------

WEDNESDAY = datetime(2027, 1, 6, 10, 0, tzinfo=LOCAL_TZ)


def _at(moment, *args):
    out = StringIO()
    with patch("django.utils.timezone.now", return_value=moment):
        call_command("seed_demo", "--users", "41", "--weeks", "2", *args, stdout=out)
    return out.getvalue()


def _regular():
    return User.objects.get(email=demo_data.employee_email(1))


def _scan_share(pole):
    """Share of office days with a kiosk scan, as the team comparison counts them."""
    days = {}
    for clock in Clock.objects.filter(
        user__pole=pole, user__role=User.Role.EMPLOYEE, work_mode=WorkMode.OFFICE
    ):
        key = (clock.user_id, clock.clock_in.astimezone(LOCAL_TZ).date())
        scanned = Clock.Source.QR in (clock.source, clock.clock_out_source)
        days[key] = days.get(key, False) or scanned
    return sum(days.values()) / len(days)


def test_the_history_ends_yesterday_on_the_clock_of_paris():
    # 00:30 in Paris is still the day before in UTC.
    _at(datetime(2027, 1, 5, 0, 30, tzinfo=LOCAL_TZ))
    assert max(_local_days(Clock.objects.all())) == date(2027, 1, 4)


def test_office_days_are_partly_scanned_at_a_demo_kiosk():
    seed()
    assert Clock.objects.filter(source=Clock.Source.QR).exists()
    assert Clock.objects.filter(clock_out_source=Clock.Source.QR).exists()
    remote = Clock.objects.filter(work_mode=WorkMode.REMOTE)
    assert not remote.filter(source=Clock.Source.QR).exists()
    assert not remote.filter(clock_out_source=Clock.Source.QR).exists()


def test_demo_kiosks_can_never_be_used():
    seed()
    used = Kiosk.objects.filter(clocks__isnull=False).distinct()
    names = {name for name, _, _ in demo_data.DEMO_KIOSKS}
    assert used.exists()
    assert set(used.values_list("name", flat=True)) <= names
    assert not Kiosk.objects.filter(name__in=names, is_active=True).exists()


def test_one_pole_mostly_clocks_from_the_app():
    seed()
    assert _scan_share(User.Pole.IT) > _scan_share(demo_data.LOW_KIOSK_POLE)


def test_leave_requests_exist_at_every_stage():
    seed()
    requests = LeaveRequest.objects.all()
    assert set(requests.values_list("status", flat=True)) == {
        LeaveRequest.Status.PENDING,
        LeaveRequest.Status.APPROVED,
        LeaveRequest.Status.REJECTED,
    }
    assert not requests.filter(type=Absence.Type.SICK).exists()
    today = demo_data.local_today()
    for request in requests.select_related("absence", "reviewer", "requester"):
        assert request.requester.role == User.Role.EMPLOYEE
        if request.status == LeaveRequest.Status.PENDING:
            assert request.reviewer is None and request.decided_at is None
            assert request.start_date > today
            continue
        assert request.reviewer.role == User.Role.MANAGER
        assert request.created_at <= request.decided_at
        if request.status == LeaveRequest.Status.APPROVED:
            assert request.absence is not None
            assert (request.start_date, request.end_date) == (
                request.absence.start_date,
                request.absence.end_date,
            )
        else:
            assert request.absence is None
            assert request.decision_comment


def test_reset_removes_leave_requests_and_demo_kiosks():
    seed()
    demo_data.reset()
    assert not LeaveRequest.objects.exists()
    assert not Kiosk.objects.exists()


def test_extend_fills_the_days_since_the_last_seed():
    _at(WEDNESDAY)
    before = (AuditLog.objects.count(), Team.objects.count(), LeaveRequest.objects.count())

    output = _at(WEDNESDAY + timedelta(days=7), "--extend")

    assert "7 jour(s)" in output
    days = _local_days(Clock.objects.filter(user=_regular()))
    assert {date(2027, 1, d) for d in (6, 7, 8, 11, 12)} <= days
    assert date(2027, 1, 13) not in days
    after = (AuditLog.objects.count(), Team.objects.count(), LeaveRequest.objects.count())
    assert after == before


def test_extend_never_clocks_a_day_twice():
    _at(WEDNESDAY)
    _at(WEDNESDAY + timedelta(days=7), "--extend")
    output = _at(WEDNESDAY + timedelta(days=7), "--extend")
    assert "déjà à jour" in output
    per_day = {}
    for clock in Clock.objects.exclude(status=Clock.Status.SUPERSEDED):
        key = (clock.user_id, clock.clock_in.astimezone(LOCAL_TZ).date())
        per_day[key] = per_day.get(key, 0) + 1
    assert max(per_day.values()) <= 2


def test_extend_leaves_a_day_already_clocked_alone():
    _at(WEDNESDAY)
    regular = _regular()
    Clock.objects.create(
        user=regular,
        clock_in=datetime(2027, 1, 7, 9, 0, tzinfo=LOCAL_TZ),
        clock_out=datetime(2027, 1, 7, 17, 0, tzinfo=LOCAL_TZ),
        work_mode=WorkMode.OFFICE,
    )
    _at(WEDNESDAY + timedelta(days=7), "--extend")
    on_that_day = [
        clock
        for clock in Clock.objects.all()
        if clock.clock_in.astimezone(LOCAL_TZ).date() == date(2027, 1, 7)
    ]
    assert len([clock for clock in on_that_day if clock.user_id == regular.id]) == 1
    # One account clocking live does not stop the others from being filled.
    assert len({clock.user_id for clock in on_that_day}) > 10


def test_extend_needs_demo_data():
    with pytest.raises(CommandError, match="Aucune donnée de démo"):
        call_command("seed_demo", "--extend", stdout=StringIO())


def test_extend_and_reset_do_not_go_together():
    seed()
    with pytest.raises(CommandError, match="ne vont pas ensemble"):
        call_command("seed_demo", "--extend", "--reset", stdout=StringIO())
