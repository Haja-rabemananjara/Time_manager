import datetime
import uuid

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework import status
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.models import WorkContract
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 11, 2)
SUNDAY = MONDAY + datetime.timedelta(days=6)
NEXT_SUNDAY = SUNDAY + datetime.timedelta(days=7)
PERIOD = {"from": MONDAY.isoformat(), "to": SUNDAY.isoformat()}


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def data():
    manager = ManagerFactory()
    member = UserFactory()
    colleague = UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    other_team = Team.objects.create(name="Finance", manager=ManagerFactory())
    TeamMembership.objects.create(team=team, user=member, joined_at=MONDAY)
    TeamMembership.objects.create(team=team, user=colleague, joined_at=MONDAY)
    return {
        "admin": AdminFactory(),
        "manager": manager,
        "member": member,
        "colleague": colleague,
        "outsider": UserFactory(),
        "team": team,
        "other_team": other_team,
    }


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def at(day, hour, minute=0):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=LOCAL_TZ)


def work(user, day, start_hour, end_hour, end_day=None, **extra):
    return Clock.objects.create(
        user=user,
        work_mode="office",
        clock_in=at(day, start_hour),
        clock_out=at(end_day or day, end_hour),
        **extra,
    )


def employee_url(user):
    return f"/api/v1/reports/employee/{user.id}/"


def team_url(team):
    return f"/api/v1/reports/team/{team.id}/"


def hours_by_date(response):
    return {row["date"]: row["hours"] for row in response.data["days"]}


class TestEmployeeReport:
    def test_hours_per_day_and_per_week(self, data):
        work(data["member"], MONDAY, 9, 17)
        work(data["member"], MONDAY + datetime.timedelta(days=1), 9, 13)
        work(data["member"], SUNDAY + datetime.timedelta(days=1), 9, 12)
        response = client_for(data["manager"]).get(
            employee_url(data["member"]), {"from": MONDAY, "to": NEXT_SUNDAY}
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data["total_hours"] == 15.0
        assert len(response.data["days"]) == 14
        assert hours_by_date(response)[MONDAY.isoformat()] == 8.0
        assert hours_by_date(response)[SUNDAY.isoformat()] == 0.0
        assert response.data["weeks"] == [
            {"week_start": MONDAY.isoformat(), "hours": 12.0},
            {"week_start": (MONDAY + datetime.timedelta(days=7)).isoformat(), "hours": 3.0},
        ]

    def test_night_shift_is_split_at_midnight(self, data):
        tuesday = MONDAY + datetime.timedelta(days=1)
        work(data["member"], MONDAY, 22, 2, end_day=tuesday)
        response = client_for(data["manager"]).get(employee_url(data["member"]), PERIOD)
        assert hours_by_date(response)[MONDAY.isoformat()] == 2.0
        assert hours_by_date(response)[tuesday.isoformat()] == 2.0

    def test_unfinished_and_outside_clocks_count_zero(self, data):
        work(data["member"], MONDAY, 9, 17, status=Clock.Status.INCOMPLETE)
        Clock.objects.create(user=data["member"], work_mode="office", clock_in=at(MONDAY, 9))
        work(data["member"], MONDAY - datetime.timedelta(days=1), 9, 17)
        response = client_for(data["manager"]).get(employee_url(data["member"]), PERIOD)
        assert response.data["total_hours"] == 0.0

    def test_admin_sees_anyone(self, data):
        response = client_for(data["admin"]).get(employee_url(data["outsider"]), PERIOD)
        assert response.status_code == status.HTTP_200_OK
        assert response.data["user"]["id"] == str(data["outsider"].id)

    @pytest.mark.parametrize("target", ["outsider", "manager"])
    def test_manager_gets_403_outside_his_teams(self, data, target):
        response = client_for(data["manager"]).get(employee_url(data[target]), PERIOD)
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_employee_gets_403(self, data):
        response = client_for(data["member"]).get(employee_url(data["member"]), PERIOD)
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_manager_still_reads_someone_who_left_during_the_period(self, data):
        """What the team report covers, its reader must be able to open."""
        TeamMembership.objects.filter(team=data["team"], user=data["member"]).update(
            left_at=MONDAY + datetime.timedelta(days=2)
        )
        response = client_for(data["manager"]).get(employee_url(data["member"]), PERIOD)
        assert response.status_code == status.HTTP_200_OK

    def test_manager_gets_403_for_someone_who_left_before_the_period(self, data):
        TeamMembership.objects.filter(team=data["team"], user=data["member"]).update(
            joined_at=MONDAY - datetime.timedelta(days=30),
            left_at=MONDAY - datetime.timedelta(days=1),
        )
        response = client_for(data["manager"]).get(employee_url(data["member"]), PERIOD)
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_anonymous_gets_401(self, data):
        response = APIClient().get(employee_url(data["member"]), PERIOD)
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_unknown_employee_gets_404(self, data):
        response = client_for(data["admin"]).get(
            f"/api/v1/reports/employee/{uuid.uuid4()}/", PERIOD
        )
        assert response.status_code == status.HTTP_404_NOT_FOUND


class TestPeriodValidation:
    @pytest.mark.parametrize(
        "params",
        [
            {},
            {"from": "lundi", "to": "2026-11-08"},
            {"from": "2026-11-08", "to": "2026-11-02"},
            {"from": "2026-01-01", "to": "2027-01-02"},
        ],
    )
    def test_invalid_period_gets_400(self, data, params):
        response = client_for(data["admin"]).get(employee_url(data["member"]), params)
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_a_full_year_is_allowed(self, data):
        response = client_for(data["admin"]).get(
            employee_url(data["member"]), {"from": "2026-01-01", "to": "2026-12-31"}
        )
        assert response.status_code == status.HTTP_200_OK


class TestTeamReport:
    def test_averages_per_member_and_for_the_team(self, data):
        work(data["member"], MONDAY, 9, 17)
        work(data["member"], MONDAY + datetime.timedelta(days=1), 9, 13)
        response = client_for(data["manager"]).get(team_url(data["team"]), PERIOD)
        assert response.status_code == status.HTTP_200_OK
        assert response.data["team"]["name"] == "Support"
        members = {row["user"]["id"]: row for row in response.data["per_member"]}
        member = members[str(data["member"].id)]
        assert member["total_hours"] == 12.0
        assert member["daily_avg"] == 6.0
        assert member["weekly_avg"] == 12.0
        assert members[str(data["colleague"].id)]["total_hours"] == 0.0
        assert response.data["daily_avg"] == 3.0
        assert response.data["weekly_avg"] == 6.0

    def test_lists_the_public_holidays_of_the_period(self, data):
        response = client_for(data["manager"]).get(
            team_url(data["team"]), {"from": "2026-12-21", "to": "2027-01-03"}
        )
        assert response.data["holidays"] == ["2026-12-25", "2027-01-01"]
        
    def test_each_member_carries_the_hours_owed(self, data):
        """The table reads the same hours owed as the KPI and the alerts."""
        WorkContract.objects.create(
            user=data["member"], start_date=MONDAY - datetime.timedelta(days=30), weekly_hours=35
        )
        work(data["member"], MONDAY, 9, 17)
        response = client_for(data["manager"]).get(team_url(data["team"]), PERIOD)
        members = {row["user"]["id"]: row for row in response.data["per_member"]}
        member = members[str(data["member"].id)]
        assert member["due_hours"] == 35.0
        assert member["gap_hours"] == round(8.0 - 35.0, 1)
        assert members[str(data["colleague"].id)]["due_hours"] is None

    def test_query_count_does_not_grow_with_the_team(self, data):
        """One more member must not cost one more round trip."""
        client = client_for(data["manager"])
        with CaptureQueriesContext(connection) as small:
            client.get(team_url(data["team"]), PERIOD)
        for _ in range(4):
            TeamMembership.objects.create(team=data["team"], user=UserFactory(), joined_at=MONDAY)
        with CaptureQueriesContext(connection) as large:
            client.get(team_url(data["team"]), PERIOD)
        assert len(large) == len(small)

    def test_counts_the_late_arrivals_of_each_member(self, data):
        tuesday = MONDAY + datetime.timedelta(days=1)
        for day, minute in ((MONDAY, 11), (tuesday, 10)):
            Schedule.objects.create(
                user=data["member"],
                created_by=data["manager"],
                date=day,
                planned_start=datetime.time(9),
                planned_end=datetime.time(17),
            )
            Clock.objects.create(
                user=data["member"],
                work_mode="office",
                clock_in=at(day, 9, minute),
                clock_out=at(day, 17),
            )
        response = client_for(data["manager"]).get(team_url(data["team"]), PERIOD)
        members = {row["user"]["id"]: row for row in response.data["per_member"]}
        assert members[str(data["member"].id)]["late_count"] == 1
        assert members[str(data["colleague"].id)]["late_count"] == 0

    def test_counts_the_planned_slots_per_weekday(self, data):
        """The page draws its site charts from these counts, not from every slot."""
        tuesday = MONDAY + datetime.timedelta(days=1)
        for day, start, extra in (
            (MONDAY, 9, {}),
            (MONDAY, 13, {"work_mode": "remote", "remote_status": "rejected"}),
            (tuesday, 9, {"work_mode": "remote", "remote_status": "approved"}),
            (tuesday, 13, {"type": "leave"}),
        ):
            Schedule.objects.create(
                user=data["member"],
                created_by=data["manager"],
                date=day,
                planned_start=datetime.time(start),
                planned_end=datetime.time(start + 3),
                **extra,
            )
        response = client_for(data["manager"]).get(team_url(data["team"]), PERIOD)
        members = {row["user"]["id"]: row for row in response.data["per_member"]}
        assert members[str(data["member"].id)]["planned_slots"] == [
            {"weekday": 0, "on_site": 2, "remote": 0},
            {"weekday": 1, "on_site": 0, "remote": 1},
        ]
        assert members[str(data["colleague"].id)]["planned_slots"] == []

    def test_members_who_left_before_the_period_are_ignored(self, data):
        former = UserFactory()
        before = MONDAY - datetime.timedelta(days=30)
        TeamMembership.objects.create(
            team=data["team"], user=former, joined_at=before, left_at=before
        )
        leaver = UserFactory()
        TeamMembership.objects.create(
            team=data["team"], user=leaver, joined_at=before, left_at=MONDAY
        )
        response = client_for(data["manager"]).get(team_url(data["team"]), PERIOD)
        ids = {row["user"]["id"] for row in response.data["per_member"]}
        assert str(former.id) not in ids
        assert str(leaver.id) in ids

    def test_empty_team_has_zero_averages(self, data):
        response = client_for(data["admin"]).get(team_url(data["other_team"]), PERIOD)
        assert response.status_code == status.HTTP_200_OK
        assert response.data["per_member"] == []
        assert response.data["daily_avg"] == 0.0

    def test_manager_gets_403_on_another_team(self, data):
        response = client_for(data["manager"]).get(team_url(data["other_team"]), PERIOD)
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_employee_gets_403(self, data):
        response = client_for(data["member"]).get(team_url(data["team"]), PERIOD)
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_unknown_team_gets_404(self, data):
        response = client_for(data["admin"]).get(f"/api/v1/reports/team/{uuid.uuid4()}/", PERIOD)
        assert response.status_code == status.HTTP_404_NOT_FOUND
