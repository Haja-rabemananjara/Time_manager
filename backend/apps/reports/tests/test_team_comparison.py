"""Teams compared on legal violations, contract gap, remote and on-site shares."""

from datetime import date, datetime, timedelta

import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.clocks.models import Clock, Kiosk
from apps.clocks.selectors import LOCAL_TZ
from apps.system.models import SystemSettings
from apps.teams.models import Team, TeamMembership
from apps.users.models import WorkContract
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = date(2026, 3, 2)


def make_team(name, manager=None):
    team = Team.objects.create(name=name, manager=manager or ManagerFactory())
    member = UserFactory()
    TeamMembership.objects.create(team=team, user=member, joined_at=date(2026, 1, 1))
    return team, member


def contract(user):
    WorkContract.objects.create(user=user, weekly_hours=35, start_date=date(2026, 1, 1))


def work(user, day_index, hours, mode, **fields):
    start = datetime.combine(MONDAY + timedelta(days=day_index), datetime.min.time(), LOCAL_TZ)
    start += timedelta(hours=8)
    Clock.objects.create(
        user=user,
        clock_in=start,
        clock_out=start + timedelta(hours=hours),
        work_mode=mode,
        **fields,
    )


def a_kiosk():
    return Kiosk.objects.create(
        name="Accueil", location="Hall", totp_secret="s", device_key_hash="h"
    )


def team_of(size):
    team = Team.objects.create(name="Grande", manager=ManagerFactory())
    people = [UserFactory() for _ in range(size)]
    for person in people:
        TeamMembership.objects.create(team=team, user=person, joined_at=date(2026, 1, 1))
    return people


def compare(user, **params):
    client = APIClient()
    client.force_authenticate(user)
    query = {"from": "2026-03-02", "to": "2026-03-06", **params}
    return client.get(reverse("report-team-comparison"), query)


def test_each_team_gets_its_figures_and_alerts():
    _, tired = make_team("A")
    _, steady = make_team("B")
    contract(tired)
    contract(steady)
    work(tired, 0, 11, "remote")
    for day in range(5):
        work(steady, day, 7, "office")

    response = compare(AdminFactory())

    assert response.status_code == 200
    assert response.data["thresholds"] == {
        "violations": 0,
        "gap_hours": 2.0,
        "remote_percent": 60.0,
    }
    first, second = response.data["teams"]
    assert (first["violations"], first["gap_hours"], first["remote_percent"]) == (1, -24.0, 100.0)
    assert first["alerts"] == ["violations", "gap_hours", "remote_percent"]
    assert (second["violations"], second["gap_hours"], second["remote_percent"]) == (0, 0.0, 0.0)
    assert second["alerts"] == []


def test_a_longer_period_allows_a_larger_gap():
    data = compare(AdminFactory(), to="2026-03-29").data
    assert data["thresholds"]["gap_hours"] == 8.0


def test_a_day_partly_on_site_is_not_a_remote_day():
    _, member = make_team("A")
    work(member, 0, 3, "remote")
    start = datetime.combine(MONDAY, datetime.min.time(), LOCAL_TZ) + timedelta(hours=13)
    Clock.objects.create(
        user=member, clock_in=start, clock_out=start + timedelta(hours=4), work_mode="office"
    )

    [row] = compare(AdminFactory()).data["teams"]

    assert row["remote_percent"] == 0.0
    assert row["gap_hours"] is None


def test_an_empty_team_and_no_remote_limit_raise_nothing():
    settings = SystemSettings.load()
    settings.remote_max_days_per_week = None
    settings.save()
    Team.objects.create(name="Vide", manager=ManagerFactory())

    data = compare(AdminFactory()).data

    assert data["thresholds"]["remote_percent"] is None
    [row] = data["teams"]
    assert row["members"] == 0
    assert row["gap_hours"] is None
    assert row["remote_percent"] is None
    assert row["alerts"] == []


def test_a_manager_only_compares_their_own_teams():
    manager = ManagerFactory()
    make_team("Mienne", manager)
    make_team("Autre")

    response = compare(manager)

    assert [row["team"]["name"] for row in response.data["teams"]] == ["Mienne"]


def test_an_employee_is_refused_and_the_period_is_checked():
    assert compare(UserFactory()).status_code == 403
    assert compare(AdminFactory(), to="2026-02-01").status_code == 400


def test_the_onsite_share_counts_the_days_scanned_at_a_kiosk():
    door = a_kiosk()
    people = team_of(5)
    for person in people:
        work(person, 0, 7, "office")
    work(people[0], 1, 7, "office", source="qr", kiosk=door)
    work(people[1], 1, 7, "office", clock_out_source="qr", clock_out_kiosk=door)
    for person in people[2:]:
        work(person, 1, 7, "office")

    [row] = compare(AdminFactory()).data["teams"]

    assert row["onsite_percent"] == 20.0
    assert row["alerts"] == []


def test_the_onsite_share_is_hidden_under_five_people_who_clocked():
    door = a_kiosk()
    people = team_of(5)
    for person in people[:4]:
        work(person, 0, 7, "office", source="qr", kiosk=door)

    [row] = compare(AdminFactory()).data["teams"]

    assert row["members"] == 5
    assert row["onsite_percent"] is None


def test_a_kiosk_clock_is_an_ordinary_presence():
    door = a_kiosk()
    _, member = make_team("A")
    contract(member)
    for day in range(5):
        work(member, day, 7, "office", source="qr", kiosk=door)

    [row] = compare(AdminFactory()).data["teams"]

    assert (row["violations"], row["gap_hours"], row["remote_percent"]) == (0, 0.0, 0.0)
