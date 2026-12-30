"""Manager alerts: one rule set behind the panel, the email and the notification."""

import datetime

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.absences.models import Absence
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports import alerts
from apps.reports.compliance import Rule
from apps.reports.kpis import _today
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.models import WorkContract
from apps.users.tests.factories import ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 11, 2)
SUNDAY = MONDAY + datetime.timedelta(days=6)
URL = "/api/v1/reports/alerts/"
PERIOD = {"from": MONDAY.isoformat(), "to": SUNDAY.isoformat()}


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def contract(user, weekly=35):
    return WorkContract.objects.create(user=user, start_date=MONDAY, weekly_hours=weekly)


def work(user, on, start, end):
    return Clock.objects.create(
        user=user,
        work_mode="office",
        clock_in=datetime.datetime.combine(on, datetime.time(start), tzinfo=LOCAL_TZ),
        clock_out=datetime.datetime.combine(on, datetime.time(end), tzinfo=LOCAL_TZ),
    )


def full_week(user, start, end):
    for offset in range(5):
        work(user, MONDAY + datetime.timedelta(days=offset), start, end)


def next_friday():
    today = _today()
    return today + datetime.timedelta(days=(4 - today.weekday()) % 7)


def leave(user, day):
    return Absence.objects.create(
        user=user,
        created_by=user,
        type=Absence.Type.PAID_LEAVE,
        start_date=day,
        end_date=day,
    )


def remote_request(user, manager, day):
    return Schedule.objects.create(
        user=user,
        created_by=manager,
        date=day,
        planned_start=datetime.time(9),
        planned_end=datetime.time(17),
        work_mode="remote",
        remote_status=Schedule.RemoteStatus.PENDING,
    )


def kinds(found):
    return [alert["kind"] for alert in found]


class TestContract:
    def test_no_clock_at_all_is_a_danger(self):
        user = UserFactory()
        contract(user)
        found = alerts.build([user], MONDAY, SUNDAY)
        assert kinds(found) == [alerts.Kind.NO_CLOCK]
        assert found[0]["severity"] == "danger"

    def test_someone_without_contract_raises_nothing(self):
        """No contract, no hours owed, so no gap to report."""
        assert alerts.build([UserFactory()], MONDAY, SUNDAY) == []

    def test_hours_above_the_contract(self):
        user = UserFactory()
        contract(user)
        full_week(user, 8, 17)
        found = alerts.build([user], MONDAY, SUNDAY)
        assert kinds(found) == [alerts.Kind.OVER_CONTRACT]
        assert "au-dessus" in found[0]["detail"]

    def test_hours_below_the_contract(self):
        user = UserFactory()
        contract(user)
        work(user, MONDAY, 9, 12)
        found = alerts.build([user], MONDAY, SUNDAY)
        assert kinds(found) == [alerts.Kind.UNDER_CONTRACT]
        assert "-32 h 00" in found[0]["detail"]

    def test_a_week_of_paid_leave_is_not_a_missing_clock(self):
        """Nobody is red for being on holiday: the hours were never owed."""
        user = UserFactory()
        contract(user)
        Absence.objects.create(
            user=user,
            created_by=user,
            type=Absence.Type.PAID_LEAVE,
            start_date=MONDAY,
            end_date=SUNDAY,
        )
        assert alerts.build([user], MONDAY, SUNDAY) == []

    @pytest.mark.parametrize(
        ("days", "limit"), [(1, 2.0), (7, 2.0), (14, 4.0), (28, 8.0), (91, 26.0)]
    )
    def test_the_allowed_gap_grows_with_the_period(self, days, limit):
        end = MONDAY + datetime.timedelta(days=days - 1)
        long_after = datetime.date(2028, 1, 3)
        assert alerts.gap_limit(MONDAY, end, long_after) == limit

    def test_the_coming_days_do_not_raise_the_allowed_gap(self):
        in_two_weeks = MONDAY + datetime.timedelta(days=14)
        assert alerts.gap_limit(MONDAY, datetime.date(2026, 12, 31), in_two_weeks) == 4.0

    def test_the_same_gap_is_an_alert_over_a_week_not_over_a_month(self):
        """Three hours too many in the first week, then three normal weeks."""
        user = UserFactory()
        contract(user)
        for week in range(4):
            for offset in range(5):
                day = MONDAY + datetime.timedelta(days=7 * week + offset)
                if day != datetime.date(2026, 11, 11):  # A public holiday: nothing is due.
                    work(user, day, 9, 19 if day == MONDAY else 16)
        month_end = MONDAY + datetime.timedelta(days=27)
        assert kinds(alerts.build([user], MONDAY, SUNDAY)) == [alerts.Kind.OVER_CONTRACT]
        assert alerts.build([user], MONDAY, month_end) == []
        
    def test_a_gap_under_two_hours_raises_nothing(self):
        user = UserFactory()
        contract(user)
        full_week(user, 9, 16)
        assert alerts.build([user], MONDAY, SUNDAY) == []


class TestLegal:
    def test_a_violation_carries_the_rule_and_the_limit(self):
        user = UserFactory()
        work(user, MONDAY, 8, 19)
        found = alerts.build([user], MONDAY, SUNDAY)
        violation = next(alert for alert in found if alert["kind"] == Rule.DAILY_MAX)
        assert violation["severity"] == "danger"
        assert violation["measured"] == 11.0
        assert violation["limit"] == 10.0


class TestAbsenceReturn:
    def test_a_friday_return_lands_on_monday(self):
        user = UserFactory()
        friday = next_friday()
        leave(user, friday)
        found = alerts.build([user], MONDAY, SUNDAY)
        assert kinds(found) == [alerts.Kind.ABSENCE_RETURN]
        assert found[0]["period_end"] == friday + datetime.timedelta(days=3)

    def test_the_reason_is_never_exposed(self):
        """A manager learns when someone comes back, never why they left."""
        user = UserFactory()
        absence = leave(user, next_friday())
        absence.type = Absence.Type.SICK
        absence.save()
        found = alerts.build([user], MONDAY, SUNDAY)
        assert "sick" not in str(found).lower()
        assert "maladie" not in str(found).lower()


class TestLateRemote:
    def test_several_requests_are_grouped_per_person(self):
        user, manager = UserFactory(), ManagerFactory()
        today = _today()
        oldest = today - datetime.timedelta(days=10)
        remote_request(user, manager, oldest)
        remote_request(user, manager, today - datetime.timedelta(days=5))
        found = alerts.build([user], MONDAY, SUNDAY)
        assert kinds(found) == [alerts.Kind.LATE_REMOTE]
        assert found[0]["title"] == "Demandes de télétravail en retard"
        assert found[0]["measured"] == 2.0
        assert found[0]["period_start"] == oldest

    def test_a_single_request_stays_singular(self):
        user, manager = UserFactory(), ManagerFactory()
        remote_request(user, manager, _today() - datetime.timedelta(days=3))
        found = alerts.build([user], MONDAY, SUNDAY)
        assert found[0]["title"] == "Demande de télétravail en retard"

    def test_a_request_for_a_day_still_ahead_is_not_late(self):
        user, manager = UserFactory(), ManagerFactory()
        remote_request(user, manager, _today() + datetime.timedelta(days=3))
        assert alerts.build([user], MONDAY, SUNDAY) == []


class TestOrderAndCost:
    def test_worst_first(self):
        user = UserFactory()
        contract(user)
        work(user, MONDAY, 9, 12)
        leave(user, next_friday())
        found = alerts.build([user], MONDAY, SUNDAY)
        assert [alert["severity"] for alert in found] == ["warning", "info"]

    def test_query_count_does_not_grow_with_the_team(self):
        alone = [UserFactory()]
        crowd = [*alone, *(UserFactory() for _ in range(4))]
        for user in crowd:
            contract(user)
        with CaptureQueriesContext(connection) as one:
            alerts.build(alone, MONDAY, SUNDAY)
        with CaptureQueriesContext(connection) as many:
            alerts.build(crowd, MONDAY, SUNDAY)
        assert len(many) == len(one) == 8


class TestEndpoint:
    def test_a_manager_reads_the_alerts_of_their_team(self):
        manager, member = ManagerFactory(), UserFactory()
        team = Team.objects.create(name="Support", manager=manager)
        TeamMembership.objects.create(team=team, user=member, joined_at=MONDAY)
        contract(member)
        client = APIClient()
        client.force_authenticate(manager)
        response = client.get(URL, {**PERIOD, "target": f"team:{team.id}"})
        assert response.status_code == 200
        assert response.data["alerts"][0]["kind"] == alerts.Kind.NO_CLOCK
        assert response.data["alerts"][0]["user"]["id"] == str(member.id)

    def test_a_team_you_do_not_manage_is_refused(self):
        team = Team.objects.create(name="Autre", manager=ManagerFactory())
        client = APIClient()
        client.force_authenticate(ManagerFactory())
        response = client.get(URL, {**PERIOD, "target": f"team:{team.id}"})
        assert response.status_code == 403
