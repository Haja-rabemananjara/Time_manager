"""Weekly trends of a team: averages only, small groups hidden, no current week."""

import json
from datetime import date, datetime, timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports import kpis
from apps.teams.models import Team, TeamMembership
from apps.users.models import WorkContract
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = date(2026, 3, 2)
NEXT_MONDAY = date(2026, 3, 9)


@pytest.fixture(autouse=True)
def today(monkeypatch):
    """A Wednesday: the week of March 16th is still running."""
    monkeypatch.setattr(kpis, "_today", lambda: date(2026, 3, 18))


def make_team(size, contracts=True):
    team = Team.objects.create(name="Support", manager=ManagerFactory())
    members = UserFactory.create_batch(size)
    for member in members:
        TeamMembership.objects.create(team=team, user=member, joined_at=date(2026, 1, 1))
        if contracts:
            WorkContract.objects.create(user=member, weekly_hours=35, start_date=date(2026, 1, 1))
    return team, members


def work(user, monday, hours=7, days=5, mode="office"):
    for index in range(days):
        start = datetime.combine(
            monday + timedelta(days=index), datetime.min.time(), LOCAL_TZ
        ) + timedelta(hours=8)
        Clock.objects.create(
            user=user, clock_in=start, clock_out=start + timedelta(hours=hours), work_mode=mode
        )


def trends(user, team, **params):
    client = APIClient()
    client.force_authenticate(user)
    query = {"from": "2026-03-02", "to": "2026-03-18", **params}
    return client.get(reverse("report-team-trends", args=[team.pk]), query)


def test_each_finished_week_has_its_averages_and_alerts():
    team, members = make_team(5)
    for member in members:
        work(member, MONDAY)
        work(member, NEXT_MONDAY, hours=11, mode="remote")
        work(member, date(2026, 3, 16), days=2)

    data = trends(team.manager, team).data

    first, second = data["weeks"]
    assert data["min_people"] == 5
    assert data["thresholds"]["gap_hours"] == 2.0
    assert first == {
        "week_start": "2026-03-02",
        "hidden": False,
        "avg_hours": 35.0,
        "violations": 0,
        "gap_hours": 0.0,
        "remote_percent": 0.0,
        "alerts": [],
    }
    assert second["week_start"] == "2026-03-09"
    assert (second["avg_hours"], second["gap_hours"], second["remote_percent"]) == (55, 20, 100)
    # Per person: five days above 10 h, and one week above 48 h.
    assert second["violations"] == 30
    assert second["alerts"] == ["violations", "gap_hours", "remote_percent"]


def test_the_answer_never_names_anyone():
    team, members = make_team(5)
    for member in members:
        work(member, MONDAY)

    body = json.dumps(trends(team.manager, team).json())

    for member in members:
        assert str(member.pk) not in body
        assert member.email not in body


def test_a_week_with_too_few_people_is_hidden():
    team, members = make_team(5)
    for member in members[:4]:
        work(member, MONDAY, hours=11)

    [first, _] = trends(team.manager, team).data["weeks"]

    assert first["hidden"] is True
    assert first["alerts"] == []
    for indicator in ("avg_hours", "violations", "gap_hours", "remote_percent"):
        assert first[indicator] is None


def test_the_contract_gap_needs_enough_contracts_too():
    team, members = make_team(5, contracts=False)
    WorkContract.objects.create(user=members[0], weekly_hours=35, start_date=date(2026, 1, 1))
    for member in members:
        work(member, MONDAY)

    [first, _] = trends(team.manager, team).data["weeks"]

    assert first["avg_hours"] == 35.0
    assert first["gap_hours"] is None


def test_someone_who_left_only_counts_while_in_the_team():
    team, members = make_team(5)
    for member in members:
        work(member, MONDAY)
        work(member, NEXT_MONDAY)
    TeamMembership.objects.filter(user=members[0]).update(left_at=date(2026, 3, 6))

    weeks = trends(team.manager, team).data["weeks"]

    assert [week["hidden"] for week in weeks] == [False, True]


def test_a_period_without_a_finished_week_is_empty():
    team, _ = make_team(1)

    assert trends(team.manager, team, **{"from": "2026-03-16"}).data["weeks"] == []


def test_more_weeks_cost_no_more_queries(django_assert_num_queries):
    team, members = make_team(5)
    for member in members:
        work(member, MONDAY)
    trends(team.manager, team)  # The first call creates the company settings.

    with CaptureQueriesContext(connection) as two_weeks:
        trends(team.manager, team)
    with django_assert_num_queries(len(two_weeks)):
        response = trends(team.manager, team, **{"from": "2025-12-01"})

    assert len(response.data["weeks"]) == 15


def test_only_the_manager_of_the_team_and_admins_can_read_it():
    team, [member] = make_team(1)

    assert trends(AdminFactory(), team).status_code == 200
    assert trends(ManagerFactory(), team).status_code == 403
    assert trends(member, team).status_code == 403
    assert trends(team.manager, team, to="2026-02-01").status_code == 400
