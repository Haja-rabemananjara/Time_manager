import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports import kpis
from apps.reports.kpis import KPI_REGISTRY
from apps.teams.models import Team
from apps.users.tests.factories import ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/reports/history/"
MONDAY = datetime.date(2026, 1, 5)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def get(user, **params):
    client = APIClient()
    client.force_authenticate(user)
    return client.get(URL, params)


def test_one_row_per_month_cut_to_the_period():
    rows = kpis.monthly_history(
        [UserFactory()], datetime.date(2025, 12, 15), datetime.date(2026, 2, 10)
    )
    assert [(row["date_from"], row["date_to"]) for row in rows] == [
        (datetime.date(2025, 12, 15), datetime.date(2025, 12, 31)),
        (datetime.date(2026, 1, 1), datetime.date(2026, 1, 31)),
        (datetime.date(2026, 2, 1), datetime.date(2026, 2, 10)),
    ]
    assert rows[0]["month"] == datetime.date(2025, 12, 1)
    assert [kpi["key"] for kpi in rows[0]["kpis"]] == list(KPI_REGISTRY)
    # Nobody clocked in: no month has anything to show.
    assert [row["has_data"] for row in rows] == [False, False, False]


def test_a_month_gives_the_same_values_as_the_global_report():
    user = UserFactory()
    start = datetime.datetime.combine(MONDAY, datetime.time(9), tzinfo=LOCAL_TZ)
    Clock.objects.create(
        user=user, clock_in=start, clock_out=start.replace(hour=17), work_mode="office"
    )
    january = kpis.monthly_history([user], datetime.date(2026, 1, 1), datetime.date(2026, 1, 31))
    assert january[0]["has_data"] is True
    report = kpis.global_report([user], datetime.date(2026, 1, 1), datetime.date(2026, 1, 31))
    assert [kpi["value"] for kpi in january[0]["kpis"]] == [kpi["value"] for kpi in report]


def test_api_returns_the_months_of_the_target():
    response = get(UserFactory(), **{"from": "2025-11-01", "to": "2026-01-31"})
    assert response.status_code == status.HTTP_200_OK
    assert [row["month"] for row in response.data["months"]] == [
        "2025-11-01",
        "2025-12-01",
        "2026-01-01",
    ]
    assert set(response.data["months"][0]["kpis"][0]) == {"key", "label", "unit", "value"}


def test_manager_cannot_read_another_team_history():
    other = Team.objects.create(name="Finance", manager=ManagerFactory())
    response = get(
        ManagerFactory(), target=f"team:{other.id}", **{"from": "2026-01-01", "to": "2026-01-31"}
    )
    assert response.status_code == status.HTTP_403_FORBIDDEN


def test_history_longer_than_a_year_is_rejected():
    response = get(UserFactory(), **{"from": "2024-01-01", "to": "2026-01-31"})
    assert response.status_code == status.HTTP_400_BAD_REQUEST
