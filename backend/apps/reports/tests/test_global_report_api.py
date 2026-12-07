import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports.kpis import KPI_REGISTRY
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.models import WorkContract
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/reports/global/"
MONDAY = datetime.date(2026, 1, 5)
ONE_DAY = {"from": MONDAY.isoformat(), "to": MONDAY.isoformat()}


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def at(hour, minute=0):
    return datetime.datetime.combine(MONDAY, datetime.time(hour, minute), tzinfo=LOCAL_TZ)


@pytest.fixture
def data():
    manager = ManagerFactory()
    member = UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    other_team = Team.objects.create(name="Finance", manager=ManagerFactory())
    TeamMembership.objects.create(team=team, user=member, joined_at=MONDAY)
    return {
        "admin": AdminFactory(),
        "manager": manager,
        "member": member,
        "outsider": UserFactory(),
        "team": team,
        "other_team": other_team,
    }


def get(user, **params):
    client = APIClient()
    client.force_authenticate(user)
    return client.get(URL, {**ONE_DAY, **params})


def test_returns_every_registered_kpi_as_a_list(data):
    response = get(data["member"])
    assert response.status_code == status.HTTP_200_OK
    assert [kpi["key"] for kpi in response.data["kpis"]] == list(KPI_REGISTRY)
    assert set(response.data["kpis"][0]) == {"key", "label", "value", "unit", "previous", "trend"}
    assert response.data["target"] == f"user:{data['member'].id}"
    # By default, compared with the day before.
    assert response.data["compare"] == "previous"
    assert response.data["compare_from"] == response.data["compare_to"] == "2026-01-04"


def test_compares_with_the_same_dates_a_year_before(data):
    response = get(data["member"], compare="year")
    assert response.status_code == status.HTTP_200_OK
    assert response.data["compare"] == "year"
    assert response.data["compare_from"] == response.data["compare_to"] == "2025-01-05"


def test_compares_with_any_period_given(data):
    response = get(
        data["member"], compare="custom", compare_from="2025-06-02", compare_to="2025-06-02"
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["compare"] == "custom"
    assert response.data["compare_from"] == response.data["compare_to"] == "2025-06-02"


@pytest.mark.parametrize(
    "bounds",
    [
        {},
        {"compare_from": "2025-06-02"},
        {"compare_from": "2025-06-10", "compare_to": "2025-06-02"},
        {"compare_from": "2024-01-01", "compare_to": "2025-06-02"},
    ],
)
def test_custom_comparison_needs_a_valid_period(data, bounds):
    response = get(data["member"], compare="custom", **bounds)
    assert response.status_code == status.HTTP_400_BAD_REQUEST


def test_unknown_comparison_is_rejected(data):
    response = get(data["member"], compare="decade")
    assert response.status_code == status.HTTP_400_BAD_REQUEST


def test_values_for_one_planned_day(data):
    member = data["member"]
    Schedule.objects.create(
        user=member,
        created_by=data["manager"],
        date=MONDAY,
        planned_start=datetime.time(9, 0),
        planned_end=datetime.time(17, 0),
    )
    Clock.objects.create(user=member, clock_in=at(9, 5), clock_out=at(17), work_mode="office")
    WorkContract.objects.create(user=member, start_date=MONDAY, weekly_hours=35)

    values = {kpi["key"]: kpi["value"] for kpi in get(member).data["kpis"]}

    # Arrival 9:05 to 9:00 (on contract) : 10 min windows.
    assert values["punctuality"] == 100.0
    assert values["completeness"] == 100.0
    # 7 h 55 working day - 35 h / 5 days = 7,92 - 7 = 0,9 h.
    assert values["hours_balance"] == 0.9
    # 7 h 55 / 8 h planified = 98,96 %.
    assert values["planning_compliance"] == 99.0


def test_no_data_gives_null_values(data):
    kpis = get(data["member"]).data["kpis"]
    assert all(kpi["value"] is None and kpi["trend"] == "flat" for kpi in kpis)


def test_employee_cannot_see_someone_else(data):
    response = get(data["member"], target=f"user:{data['outsider'].id}")
    assert response.status_code == status.HTTP_403_FORBIDDEN


def test_manager_sees_member_and_own_team(data):
    manager = data["manager"]
    assert get(manager, target=f"user:{data['member'].id}").status_code == 200
    assert get(manager, target=f"team:{data['team'].id}").status_code == 200


def test_manager_cannot_see_other_team(data):
    response = get(data["manager"], target=f"team:{data['other_team'].id}")
    assert response.status_code == status.HTTP_403_FORBIDDEN


def test_admin_sees_any_team(data):
    response = get(data["admin"], target=f"team:{data['other_team'].id}")
    assert response.status_code == status.HTTP_200_OK


@pytest.mark.parametrize("target", ["team", "group:1", "user:not-a-uuid"])
def test_bad_target_is_rejected(data, target):
    response = get(data["member"], target=target)
    assert response.status_code == status.HTTP_400_BAD_REQUEST


def test_requires_authentication():
    response = APIClient().get(URL, ONE_DAY)
    assert response.status_code == status.HTTP_401_UNAUTHORIZED
