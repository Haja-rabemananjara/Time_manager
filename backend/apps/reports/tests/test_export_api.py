import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

CSV_URL = "/api/v1/reports/export/csv/"
PDF_URL = "/api/v1/reports/export/pdf/"
MONDAY = datetime.date(2026, 1, 5)
ONE_DAY = {"from": MONDAY.isoformat(), "to": MONDAY.isoformat()}


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def at(hour):
    return datetime.datetime.combine(MONDAY, datetime.time(hour), tzinfo=LOCAL_TZ)


@pytest.fixture
def data():
    manager = ManagerFactory()
    member = UserFactory(first_name="Awa", last_name="Diallo")
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=member, joined_at=MONDAY)
    Clock.objects.create(user=member, clock_in=at(9), clock_out=at(17), work_mode="office")
    return {
        "admin": AdminFactory(),
        "manager": manager,
        "member": member,
        "team": team,
        "other_team": Team.objects.create(name="Finance", manager=ManagerFactory()),
    }


def get(user, url, **params):
    client = APIClient()
    client.force_authenticate(user)
    return client.get(url, {**ONE_DAY, **params})


def test_csv_has_one_line_per_member(data):
    response = get(data["manager"], CSV_URL, target=f"team:{data['team'].id}")

    assert response.status_code == status.HTTP_200_OK
    assert response["Content-Type"] == "text/csv; charset=utf-8"
    assert 'filename="rapport-2026-01-05-2026-01-05.csv"' in response["Content-Disposition"]
    lines = response.content.decode("utf-8-sig").splitlines()
    assert lines[0].startswith("Collaborateur;Pôle;Heures réalisées")
    # 9:00 to 17:00, no contract: hours due and gap stay empty.
    assert lines[1] == "Awa Diallo;;8,00;;;1;0"


def test_pdf_is_a_pdf_file(data):
    response = get(data["manager"], PDF_URL, target=f"team:{data['team'].id}")

    assert response.status_code == status.HTTP_200_OK
    assert response["Content-Type"] == "application/pdf"
    assert response.content.startswith(b"%PDF")


def test_pdf_for_one_member(data):
    response = get(data["manager"], PDF_URL, target=f"user:{data['member'].id}")

    assert response.status_code == status.HTTP_200_OK
    assert response.content.startswith(b"%PDF")


def test_each_export_writes_one_audit_line(data):
    get(data["manager"], PDF_URL, target=f"team:{data['team'].id}")

    line = AuditLog.objects.get(action=AuditLog.Action.DATA_EXPORTED)
    assert line.actor == data["manager"]
    assert line.entity_type == "Report"
    assert line.entity_id == data["team"].id
    assert line.details == {
        "format": "pdf",
        "scope": "team",
        "from": "2026-01-05",
        "to": "2026-01-05",
    }


def test_manager_exports_one_member(data):
    response = get(data["manager"], CSV_URL, target=f"user:{data['member'].id}")

    assert response.status_code == status.HTTP_200_OK
    assert AuditLog.objects.get(action=AuditLog.Action.DATA_EXPORTED).details["scope"] == "user"


def test_admin_exports_any_team(data):
    response = get(data["admin"], CSV_URL, target=f"team:{data['other_team'].id}")
    assert response.status_code == status.HTTP_200_OK


def test_manager_cannot_export_other_team(data):
    response = get(data["manager"], CSV_URL, target=f"team:{data['other_team'].id}")

    assert response.status_code == status.HTTP_403_FORBIDDEN
    assert not AuditLog.objects.filter(action=AuditLog.Action.DATA_EXPORTED).exists()


def test_employee_cannot_export(data):
    response = get(data["member"], CSV_URL)
    assert response.status_code == status.HTTP_403_FORBIDDEN


def test_bad_period_is_rejected(data):
    response = get(data["manager"], CSV_URL, **{"from": "2026-01-05", "to": "2026-01-01"})
    assert response.status_code == status.HTTP_400_BAD_REQUEST


def test_requires_authentication():
    response = APIClient().get(CSV_URL, ONE_DAY)
    assert response.status_code == status.HTTP_401_UNAUTHORIZED
