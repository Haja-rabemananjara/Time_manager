import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/reports/arrivals/"
MONDAY = datetime.date(2026, 1, 5)
TUESDAY = MONDAY + datetime.timedelta(days=1)
TWO_DAYS = {"from": MONDAY.isoformat(), "to": TUESDAY.isoformat()}


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def at(day, hour, minute=0):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=LOCAL_TZ)


@pytest.fixture
def data():
    manager = ManagerFactory()
    member = UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=member, joined_at=MONDAY)
    for day, minute in ((MONDAY, 5), (TUESDAY, 20)):
        Schedule.objects.create(
            user=member,
            created_by=manager,
            date=day,
            planned_start=datetime.time(9, 0),
            planned_end=datetime.time(17, 0),
        )
        Clock.objects.create(
            user=member,
            clock_in=at(day, 9, minute),
            clock_out=at(day, 17),
            work_mode="office",
        )
    return {
        "admin": AdminFactory(),
        "manager": manager,
        "member": member,
        "team": team,
        "other_team": Team.objects.create(name="Finance", manager=ManagerFactory()),
    }


def get(user, **params):
    client = APIClient()
    if user is not None:
        client.force_authenticate(user)
    return client.get(URL, {**TWO_DAYS, **params})


def counts(response):
    return {b["offset"]: b["count"] for b in response.data["buckets"] if b["count"]}


def test_anonymous_gets_401():
    assert get(None).status_code == status.HTTP_401_UNAUTHORIZED


def test_manager_sees_his_team_arrivals(data):
    response = get(data["manager"], target=f"team:{data['team'].id}")

    assert response.status_code == status.HTTP_200_OK
    assert response.data["total"] == 2
    # 9:05 is within the 10-minute tolerance, 9:20 is not.
    assert response.data["late"] == 1
    assert response.data["tolerance"] == 10
    assert counts(response) == {5: 1, 20: 1}
    assert len(response.data["buckets"]) == 13


def test_manager_gets_403_on_another_team(data):
    response = get(data["manager"], target=f"team:{data['other_team'].id}")
    assert response.status_code == status.HTTP_403_FORBIDDEN


def test_employee_gets_403_on_a_team(data):
    response = get(data["member"], target=f"team:{data['team'].id}")
    assert response.status_code == status.HTTP_403_FORBIDDEN


def test_employee_sees_his_own_arrivals(data):
    response = get(data["member"])
    assert response.status_code == status.HTTP_200_OK
    assert response.data["total"] == 2


def test_gaps_are_clamped_to_thirty_minutes(data):
    Clock.objects.filter(user=data["member"], clock_in__date=TUESDAY).update(
        clock_in=at(TUESDAY, 10, 30)
    )
    response = get(data["admin"], target=f"team:{data['team'].id}")
    assert counts(response) == {5: 1, 30: 1}


def test_counts_each_clocked_day_once(data):
    member = data["member"]
    # A second slot on Monday afternoon, and a planned Tuesday-like day never clocked.
    Schedule.objects.create(
        user=member,
        created_by=data["manager"],
        date=MONDAY,
        planned_start=datetime.time(14, 0),
        planned_end=datetime.time(18, 0),
    )
    Schedule.objects.create(
        user=member,
        created_by=data["manager"],
        date=TUESDAY + datetime.timedelta(days=1),
        planned_start=datetime.time(9, 0),
        planned_end=datetime.time(17, 0),
    )

    response = get(
        data["admin"],
        target=f"team:{data['team'].id}",
        to=(TUESDAY + datetime.timedelta(days=1)).isoformat(),
    )

    assert response.data["total"] == 2
    assert counts(response) == {5: 1, 20: 1}
