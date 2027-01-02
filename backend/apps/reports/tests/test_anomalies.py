"""Anomalies of the last working day: clock-outs, late arrivals, long days."""

import datetime

import pytest
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.corrections.models import CorrectionRequest
from apps.reports import anomalies
from apps.reports.kpis import _today
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

DAY = datetime.date(2026, 11, 3)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def at(day, hour, minute=0):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=LOCAL_TZ)


def clock(user, start, end=None, status=Clock.Status.ACTIVE):
    return Clock.objects.create(
        user=user, work_mode="office", clock_in=start, clock_out=end, status=status
    )


def plan(user, day):
    return Schedule.objects.create(
        user=user,
        created_by=user,
        date=day,
        planned_start=datetime.time(9),
        planned_end=datetime.time(17),
        work_mode="office",
    )


def kinds(user, now=None):
    found = anomalies.build([user], DAY, now or at(DAY + datetime.timedelta(days=1), 12))
    return [anomaly["kind"] for anomaly in found]


@pytest.mark.parametrize(
    ("today", "expected"),
    [
        (datetime.date(2026, 11, 4), datetime.date(2026, 11, 3)),
        (datetime.date(2026, 11, 9), datetime.date(2026, 11, 6)),
        (datetime.date(2026, 11, 8), datetime.date(2026, 11, 6)),
        (datetime.date(2026, 12, 28), datetime.date(2026, 12, 24)),
    ],
    ids=["a weekday", "a monday", "a sunday", "after christmas"],
)
def test_the_previous_workday_skips_weekends_and_holidays(today, expected):
    assert anomalies.previous_workday(today) == expected


def test_a_day_without_anomaly_gives_nothing():
    user = UserFactory()
    plan(user, DAY)
    clock(user, at(DAY, 9), at(DAY, 17))
    assert kinds(user) == []


@pytest.mark.parametrize("status", [Clock.Status.INCOMPLETE, Clock.Status.ACTIVE])
def test_a_clock_left_open_is_a_missing_clock_out(status):
    user = UserFactory()
    clock(user, at(DAY, 9), status=status)
    assert kinds(user) == [anomalies.Kind.MISSING_CLOCK_OUT]


def test_a_night_shift_still_running_is_not_an_anomaly():
    user = UserFactory()
    clock(user, at(DAY, 22))
    assert kinds(user, now=at(DAY + datetime.timedelta(days=1), 2)) == []


def test_an_arrival_after_the_tolerance_is_late():
    user = UserFactory()
    plan(user, DAY)
    clock(user, at(DAY, 9, 11), at(DAY, 17))
    assert kinds(user) == [anomalies.Kind.LATE_ARRIVAL]


def test_an_arrival_within_the_tolerance_is_not_late():
    user = UserFactory()
    plan(user, DAY)
    clock(user, at(DAY, 9, 10), at(DAY, 17))
    assert kinds(user) == []


def test_a_day_over_the_daily_limit_is_too_long():
    user = UserFactory()
    clock(user, at(DAY, 7), at(DAY, 18))
    assert kinds(user) == [anomalies.Kind.LONG_DAY]


def team_with_a_long_day():
    manager, member = ManagerFactory(), UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    day = anomalies.previous_workday(_today())
    TeamMembership.objects.create(team=team, user=member, joined_at=day)
    clock(member, at(day, 7), at(day, 18))
    return team, manager, member, day


def get(team, user=None):
    client = APIClient()
    if user:
        client.force_authenticate(user)
    return client.get(f"/api/v1/reports/team/{team.id}/anomalies/")


def test_the_manager_reads_the_anomalies_of_the_team():
    team, manager, member, day = team_with_a_long_day()
    response = get(team, manager)
    assert response.status_code == 200
    assert response.data["date"] == day.isoformat()
    [anomaly] = response.data["anomalies"]
    assert anomaly["kind"] == "long_day"
    assert anomaly["user"]["id"] == str(member.id)
    assert anomaly["detail"] == "11 h travaillées, limite 10 h."


def forget(user, days_ago):
    day = _today() - datetime.timedelta(days=days_ago)
    return clock(user, at(day, 9), status=Clock.Status.INCOMPLETE)


def member_of_a_team():
    manager, member = ManagerFactory(), UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    joined = _today() - datetime.timedelta(days=90)
    TeamMembership.objects.create(team=team, user=member, joined_at=joined)
    return team, manager, member


def test_a_forgotten_departure_stays_listed_until_it_is_declared():
    team, manager, member = member_of_a_team()
    recent, older = forget(member, 3), forget(member, 12)
    forget(UserFactory(), 3)  # someone from another team

    listed = get(team, manager).data["undeclared"]
    assert [row["id"] for row in listed] == [str(older.pk), str(recent.pk)]
    assert listed[0]["user"]["id"] == str(member.pk)

    CorrectionRequest.objects.create(
        requester=member,
        original_clock=older,
        proposed_clock_in=older.clock_in,
        proposed_clock_out=older.clock_in + datetime.timedelta(hours=8),
        reason="Oubli en partant",
    )
    assert [row["id"] for row in get(team, manager).data["undeclared"]] == [str(recent.pk)]


def test_a_departure_too_old_to_be_declared_is_not_listed():
    team, manager, member = member_of_a_team()
    forget(member, 32)
    assert get(team, manager).data["undeclared"] == []


def test_an_admin_reads_any_team():
    team, *_ = team_with_a_long_day()
    assert get(team, AdminFactory()).status_code == 200


def test_the_others_are_refused():
    team, _, member, _ = team_with_a_long_day()
    assert get(team).status_code == 401
    assert get(team, member).status_code == 403
    assert get(team, ManagerFactory()).status_code == 403
