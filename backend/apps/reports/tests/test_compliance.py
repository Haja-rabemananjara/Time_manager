import datetime
from io import StringIO

import pytest
from django.core.management import call_command
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.notifications.models import Notification
from apps.reports.compliance import (
    Rule,
    find_violations,
    find_violations_bulk,
    recipients,
)
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 11, 2)
SUNDAY = MONDAY + datetime.timedelta(days=6)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def employee():
    return UserFactory()


@pytest.fixture
def manager(employee):
    manager = ManagerFactory()
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=employee, joined_at=MONDAY)
    return manager


def day(offset):
    return MONDAY + datetime.timedelta(days=offset)


def work(user, on, start, end, next_day=False, **extra):
    end_on = on + datetime.timedelta(days=1) if next_day else on
    return Clock.objects.create(
        user=user,
        work_mode="office",
        clock_in=datetime.datetime.combine(on, datetime.time(start), tzinfo=LOCAL_TZ),
        clock_out=datetime.datetime.combine(end_on, datetime.time(end), tzinfo=LOCAL_TZ),
        **extra,
    )


def rules(violations):
    return [v["rule"] for v in violations]


class TestBulk:
    def test_group_agrees_with_the_single_user_call(self, employee):
        other = UserFactory()
        work(employee, MONDAY, 8, 19)
        work(other, day(1), 7, 20)
        grouped = find_violations_bulk([employee, other], MONDAY, SUNDAY)
        for user in (employee, other):
            assert grouped[user.pk] == find_violations(user, MONDAY, SUNDAY)

    def test_query_count_does_not_grow_with_the_group(self, employee):
        group = [employee, *(UserFactory() for _ in range(4))]
        work(employee, MONDAY, 8, 19)
        with CaptureQueriesContext(connection) as alone:
            find_violations_bulk([employee], MONDAY, SUNDAY)
        with CaptureQueriesContext(connection) as crowd:
            find_violations_bulk(group, MONDAY, SUNDAY)
        assert len(crowd) == len(alone) == 1


class TestDailyMax:
    def test_more_than_ten_hours_in_a_day(self, employee):
        work(employee, MONDAY, 8, 19)
        violations = find_violations(employee, MONDAY, MONDAY)
        assert rules(violations) == [Rule.DAILY_MAX]
        assert violations[0]["measured"] == 11.0
        assert violations[0]["limit"] == 10.0

    def test_exactly_ten_hours_is_allowed(self, employee):
        work(employee, MONDAY, 8, 18)
        assert find_violations(employee, MONDAY, MONDAY) == []

    def test_unfinished_clocks_are_ignored(self, employee):
        work(employee, MONDAY, 8, 20, status=Clock.Status.INCOMPLETE)
        assert find_violations(employee, MONDAY, MONDAY) == []


class TestWeeklyMax:
    def test_more_than_48_hours_in_a_week(self, employee):
        for offset in range(5):
            work(employee, day(offset), 8, 18)
        violations = find_violations(employee, MONDAY, SUNDAY)
        assert rules(violations) == [Rule.WEEKLY_MAX]
        assert violations[0]["measured"] == 50.0
        assert violations[0]["period_end"] == SUNDAY

    def test_detected_before_the_week_is_over(self, employee):
        for offset in range(5):
            work(employee, day(offset), 8, 18)
        assert Rule.WEEKLY_MAX in rules(find_violations(employee, day(4), day(4)))


class TestWeeklyAverage:
    def _weeks_of_45_hours(self, employee, weeks):
        for week in range(weeks):
            for offset in range(5):
                work(employee, day(offset - 7 * week), 8, 17)

    def test_more_than_44_hours_over_12_weeks(self, employee):
        self._weeks_of_45_hours(employee, 12)
        violations = find_violations(employee, SUNDAY, SUNDAY)
        assert rules(violations) == [Rule.WEEKLY_AVERAGE]
        assert violations[0]["measured"] == 45.0
        assert violations[0]["period_start"] == MONDAY - datetime.timedelta(weeks=11)

    def test_eleven_heavy_weeks_stay_under_the_average(self, employee):
        self._weeks_of_45_hours(employee, 11)
        assert find_violations(employee, SUNDAY, SUNDAY) == []


class TestDailyRest:
    def test_less_than_eleven_hours_between_two_days(self, employee):
        work(employee, MONDAY, 13, 23)
        work(employee, day(1), 8, 12)
        violations = find_violations(employee, day(1), day(1))
        assert rules(violations) == [Rule.DAILY_REST]
        assert violations[0]["measured"] == 9.0

    def test_night_shift_counts_on_the_day_it_starts(self, employee):
        work(employee, MONDAY, 22, 2, next_day=True)
        work(employee, day(1), 6, 10)
        violations = find_violations(employee, day(1), day(1))
        assert rules(violations) == [Rule.DAILY_REST]
        assert violations[0]["measured"] == 4.0

    def test_lunch_break_is_not_a_daily_rest(self, employee):
        work(employee, MONDAY, 8, 12)
        work(employee, MONDAY, 13, 17)
        work(employee, day(1), 8, 12)
        assert find_violations(employee, MONDAY, day(1)) == []


class TestWeeklyRest:
    def test_no_35_hour_break_in_the_week(self, employee):
        for offset in range(-1, 8):
            work(employee, day(offset), 8, 13)
        violations = find_violations(employee, SUNDAY, SUNDAY)
        assert rules(violations) == [Rule.WEEKLY_REST]
        assert violations[0]["measured"] == 19.0

    def test_free_weekend_is_enough(self, employee):
        for offset in range(-7, 12):
            if day(offset).weekday() < 5:
                work(employee, day(offset), 8, 13)
        assert find_violations(employee, SUNDAY, SUNDAY) == []

    def test_week_without_work_is_not_checked(self, employee):
        assert find_violations(employee, SUNDAY, SUNDAY) == []


class TestNotifications:
    def test_employee_and_manager_are_notified_once(self, employee, manager):
        work(employee, MONDAY, 8, 19)
        out = StringIO()
        call_command("check_compliance", "--date", MONDAY.isoformat(), stdout=out)
        assert "1 dépassement(s), 2 notification(s)" in out.getvalue()
        alerts = Notification.objects.filter(type=Notification.Type.COMPLIANCE_ALERT)
        assert {alert.user for alert in alerts} == {employee, manager}
        assert alerts.first().payload["rule"] == Rule.DAILY_MAX

        call_command("check_compliance", "--date", MONDAY.isoformat(), stdout=StringIO())
        assert alerts.count() == 2

    def test_weekly_alert_mentions_the_whole_week(self, employee, manager):
        for offset in range(5):
            work(employee, day(offset), 8, 18)
        call_command("check_compliance", "--date", day(4).isoformat(), stdout=StringIO())
        alert = Notification.objects.get(user=manager)
        assert f"{MONDAY.isoformat()} au {SUNDAY.isoformat()}" in alert.body

    def test_alerts_are_also_sent_by_email(
        self, employee, manager, mailoutbox, django_capture_on_commit_callbacks
    ):
        work(employee, MONDAY, 8, 19)
        with django_capture_on_commit_callbacks(execute=True):
            call_command("check_compliance", "--date", MONDAY.isoformat(), stdout=StringIO())
        assert {mail.to[0] for mail in mailoutbox} == {employee.email, manager.email}
        assert "plus de 10 h travaillées dans la journée" in mailoutbox[0].body

    def test_default_date_is_yesterday(self, employee):
        out = StringIO()
        call_command("check_compliance", stdout=out)
        assert "0 dépassement(s)" in out.getvalue()

    def test_former_team_managers_are_not_notified(self, employee, manager):
        TeamMembership.objects.filter(user=employee).update(left_at=MONDAY)
        assert recipients(employee) == [employee]


class TestReports:
    def test_employee_report_lists_the_violations(self, employee, manager):
        work(employee, MONDAY, 8, 19)
        client = APIClient()
        client.force_authenticate(manager)
        response = client.get(
            f"/api/v1/reports/employee/{employee.id}/",
            {"from": MONDAY.isoformat(), "to": SUNDAY.isoformat()},
        )
        assert [v["rule"] for v in response.data["violations"]] == [Rule.DAILY_MAX]

    def test_team_report_lists_the_violations_per_member(self, employee, manager):
        work(employee, MONDAY, 8, 19)
        team = Team.objects.get(manager=manager)
        client = APIClient()
        client.force_authenticate(manager)
        response = client.get(
            f"/api/v1/reports/team/{team.id}/",
            {"from": MONDAY.isoformat(), "to": SUNDAY.isoformat()},
        )
        violation = response.data["violations"][0]
        assert violation["user"]["id"] == str(employee.id)
        assert violation["rule"] == Rule.DAILY_MAX
