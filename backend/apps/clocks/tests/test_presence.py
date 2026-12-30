import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.absences.models import Absence
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ, presence
from apps.clocks.views import shows_detail
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/presence"
TODAY = datetime.date(2026, 1, 7)  # a Wednesday
NOW = datetime.datetime(2026, 1, 7, 10, 0, tzinfo=LOCAL_TZ)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def at(day, hour, minute=0):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=LOCAL_TZ)


def clock(user, day, hour, minute=0, **fields):
    values = {"clock_out": at(day, 17), "work_mode": "office", **fields}
    return Clock.objects.create(user=user, clock_in=at(day, hour, minute), **values)


def slot(user, start, type="work", day=TODAY):
    return Schedule.objects.create(
        user=user,
        created_by=user,
        date=day,
        planned_start=start,
        planned_end=datetime.time(18, 0),
        type=type,
    )


def row_of(user, now=NOW):
    [row] = presence([user], now)
    return row["status"], row["label"], row["detail"]


class TestRules:
    def test_an_absence_wins_and_keeps_its_reason(self):
        user = UserFactory()
        Absence.objects.create(
            user=user, created_by=user, type="sick", start_date=TODAY, end_date=TODAY
        )
        clock(user, TODAY, 9)

        assert row_of(user) == ("absent", "Absent", "Absent aujourd'hui")

    def test_someone_at_work_on_a_day_off_is_not_absent(self):
        user = UserFactory()
        Absence.objects.create(
            user=user, created_by=user, type="paid_leave", start_date=TODAY, end_date=TODAY
        )
        clock(user, TODAY, 9, clock_out=None)

        assert row_of(user) == ("office", "Au bureau", "Pointé au bureau à 9h00")

    def test_a_day_of_leave_in_the_planning_is_an_absence(self):
        user = UserFactory()
        slot(user, datetime.time(9, 0), type="leave")

        assert row_of(user)[0] == "absent"

    def test_a_clock_left_open_yesterday_is_forgotten(self):
        user = UserFactory()
        clock(user, TODAY - datetime.timedelta(days=1), 9, clock_out=None)

        assert row_of(user) == ("forgotten", "Oubli de pointage", "Oubli de pointage le 06/01")

    def test_an_incomplete_clock_still_shows_even_after_clocking_in_today(self):
        user = UserFactory()
        clock(user, TODAY - datetime.timedelta(days=2), 9, status=Clock.Status.INCOMPLETE)
        clock(user, TODAY, 9)

        assert row_of(user)[2] == "Oubli de pointage le 05/01"

    def test_a_clock_to_review_is_forgotten(self):
        user = UserFactory()
        clock(user, TODAY - datetime.timedelta(days=1), 9, needs_review=True)

        assert row_of(user)[0] == "forgotten"

    def test_old_or_corrected_clocks_are_not_forgotten(self):
        user = UserFactory()
        clock(user, TODAY - datetime.timedelta(days=20), 9, status=Clock.Status.INCOMPLETE)
        clock(user, TODAY - datetime.timedelta(days=1), 9, status=Clock.Status.SUPERSEDED)

        assert row_of(user)[0] == "idle"

    def test_a_clock_left_open_long_ago_is_still_forgotten(self):
        user = UserFactory()
        clock(user, TODAY - datetime.timedelta(days=30), 9, clock_out=None)

        assert row_of(user)[0] == "forgotten"

    def test_clocked_in_at_the_office(self):
        user = UserFactory()
        clock(user, TODAY, 9, 5)

        assert row_of(user) == ("office", "Au bureau", "Pointé au bureau à 9h05")

    def test_clocked_in_from_home(self):
        user = UserFactory()
        clock(user, TODAY, 8, 30, work_mode="remote", clock_out=None)

        assert row_of(user) == ("remote", "En télétravail", "Pointé en télétravail à 8h30")

    def test_planned_and_not_clocked_in(self):
        user = UserFactory()
        slot(user, datetime.time(9, 30))

        assert row_of(user) == ("missing", "Pas encore pointé", "Pas pointé, prévu à 9h30")

    def test_planned_later_today(self):
        user = UserFactory()
        slot(user, datetime.time(14, 0))

        assert row_of(user) == ("idle", "Pas encore arrivé", "Prévu à 14h00")

    def test_nothing_planned(self):
        assert row_of(UserFactory()) == ("idle", "Rien de prévu", "Rien de prévu aujourd'hui")


@pytest.fixture
def team():
    manager = ManagerFactory()
    member = UserFactory()
    outsider = UserFactory()
    group = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=group, user=member, joined_at=TODAY)
    return {"manager": manager, "member": member, "outsider": outsider}


def get(user):
    client = APIClient()
    client.force_authenticate(user)
    return client.get(URL)


class TestApi:
    def test_an_employee_sees_only_himself_with_the_detail(self, team):
        response = get(team["member"])

        assert response.status_code == status.HTTP_200_OK
        assert [row["user_id"] for row in response.data] == [str(team["member"].pk)]
        assert response.data[0]["detail"] == "Rien de prévu aujourd'hui"

    def test_a_manager_sees_himself_and_his_team(self, team):
        response = get(team["manager"])

        ids = {row["user_id"] for row in response.data}
        assert ids == {str(team["manager"].pk), str(team["member"].pk)}
        assert all(row["detail"] for row in response.data)

    def test_an_admin_sees_every_active_account(self, team):
        team["outsider"].is_active = False
        team["outsider"].save()

        response = get(AdminFactory())

        ids = {row["user_id"] for row in response.data}
        assert str(team["member"].pk) in ids
        assert str(team["outsider"].pk) not in ids

    def test_anonymous_gets_401(self):
        assert APIClient().get(URL).status_code == status.HTTP_401_UNAUTHORIZED


def test_an_employee_never_reads_the_detail_of_someone_else():
    employee, colleague = UserFactory(), UserFactory()

    assert shows_detail(employee, colleague) is False
    assert shows_detail(employee, employee) is True
    assert shows_detail(ManagerFactory(), colleague) is True
