# pyright: reportAttributeAccessIssue=false

import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.notifications.models import Notification
from apps.schedules import services
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 1, 5)
URL = "/api/v1/schedules/"


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture(autouse=True)
def on_that_monday(monkeypatch):
    """A remote day is asked for today or later: today is MONDAY."""
    now = datetime.datetime.combine(MONDAY, datetime.time(8), tzinfo=datetime.UTC)
    monkeypatch.setattr("django.utils.timezone.now", lambda: now)


@pytest.fixture
def team_data():
    manager = ManagerFactory()
    member = UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=member, joined_at=MONDAY)
    return {"manager": manager, "member": member, "team": team}


def payload(user, **overrides):
    return {
        "user_id": str(user.id),
        "date": MONDAY.isoformat(),
        "planned_start": "09:00:00",
        "planned_end": "17:00:00",
        "type": "work",
        "work_mode": "remote",
        **overrides,
    }


def post(user, body):
    client = APIClient()
    client.force_authenticate(user)
    return client.post(URL, body, format="json")


def test_an_employee_requests_a_remote_day(team_data):
    response = post(team_data["member"], payload(team_data["member"]))

    assert response.status_code == status.HTTP_201_CREATED
    assert response.data["remote_status"] == "pending"


def test_the_manager_is_notified(team_data):
    post(team_data["member"], payload(team_data["member"]))

    notification = Notification.objects.get(type=Notification.Type.REMOTE_REQUESTED)
    assert notification.user == team_data["manager"]


def test_an_employee_cannot_plan_someone_else(team_data):
    other = UserFactory()
    assert post(team_data["member"], payload(other)).status_code == status.HTTP_403_FORBIDDEN


def test_an_employee_cannot_plan_an_office_day(team_data):
    body = payload(team_data["member"], work_mode="office")
    assert post(team_data["member"], body).status_code == status.HTTP_403_FORBIDDEN


def test_an_employee_cannot_plan_leave(team_data):
    body = payload(team_data["member"], type="leave")
    assert post(team_data["member"], body).status_code == status.HTTP_403_FORBIDDEN


def test_the_status_is_forced_to_pending(team_data):
    """Un employé ne peut pas s'auto-approuver."""
    body = payload(team_data["member"], remote_status="approved")
    response = post(team_data["member"], body)

    assert response.status_code == status.HTTP_201_CREATED
    assert response.data["remote_status"] == "pending"


def test_a_manager_remote_day_needs_no_approval(team_data):
    """Sans personne pour trancher, la demande est approuvée d'emblée."""
    slot = services.create_slot(
        model=Schedule,
        actor=AdminFactory(),
        user=team_data["manager"],
        date=MONDAY,
        planned_start=datetime.time(9, 0),
        planned_end=datetime.time(17, 0),
        work_mode="remote",
        remote_status=Schedule.RemoteStatus.PENDING,
    )
    assert slot.remote_status == "approved"
    assert not Notification.objects.filter(type=Notification.Type.REMOTE_REQUESTED).exists()


def test_an_employee_still_cannot_create_a_template(team_data):
    """L'ouverture ne concerne que les créneaux datés, pas la semaine type."""
    client = APIClient()
    client.force_authenticate(team_data["member"])
    response = client.post(
        "/api/v1/schedule-templates/",
        {
            "user_id": str(team_data["member"].id),
            "weekday": 1,
            "start_time": "09:00:00",
            "end_time": "17:00:00",
            "valid_from": MONDAY.isoformat(),
        },
        format="json",
    )
    assert response.status_code == status.HTTP_403_FORBIDDEN


def test_pending_filter_ignores_the_period(team_data):
    """Le panneau des demandes doit voir une demande lointaine."""
    far = {"date": (MONDAY + datetime.timedelta(days=84)).isoformat()}
    post(team_data["member"], payload(team_data["member"], **far))

    client = APIClient()
    client.force_authenticate(team_data["manager"])
    response = client.get(URL, {"remote_status": "pending"})

    assert response.data["count"] == 1
