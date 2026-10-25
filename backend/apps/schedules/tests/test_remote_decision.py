# pyright: reportAttributeAccessIssue=false

import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.notifications.models import Notification
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 1, 5)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def make_slot(user, creator, *, remote=True, remote_status="pending"):
    return Schedule.objects.create(
        user=user,
        created_by=creator,
        date=MONDAY,
        planned_start=datetime.time(9, 0),
        planned_end=datetime.time(17, 0),
        work_mode="remote" if remote else "office",
        remote_status=remote_status if remote else "",
    )


@pytest.fixture
def team_data():
    manager = ManagerFactory()
    member = UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=member, joined_at=MONDAY)
    return {"manager": manager, "member": member, "team": team}


def decide(user, slot, decision="approved"):
    client = APIClient()
    client.force_authenticate(user)
    return client.patch(f"/api/v1/schedules/{slot.id}/remote/", {"status": decision}, format="json")


def test_manager_approves_a_member_request(team_data):
    slot = make_slot(team_data["member"], team_data["manager"])
    response = decide(team_data["manager"], slot)

    assert response.status_code == status.HTTP_200_OK
    assert response.data["remote_status"] == "approved"
    slot.refresh_from_db()
    assert slot.remote_status == "approved"


def test_manager_rejects_a_member_request(team_data):
    slot = make_slot(team_data["member"], team_data["manager"])
    assert decide(team_data["manager"], slot, "rejected").status_code == status.HTTP_200_OK


def test_the_employee_is_notified(team_data):
    slot = make_slot(team_data["member"], team_data["manager"])
    decide(team_data["manager"], slot)

    notification = Notification.objects.get(type=Notification.Type.REMOTE_DECIDED)
    assert notification.user == team_data["member"]


def test_a_decision_is_final(team_data):
    """A decision cannot be revisited; a new request is required."""
    slot = make_slot(team_data["member"], team_data["manager"])
    decide(team_data["manager"], slot)
    second = decide(team_data["manager"], slot, "rejected")

    assert second.status_code == status.HTTP_400_BAD_REQUEST
    slot.refresh_from_db()
    assert slot.remote_status == "approved"


def test_an_office_slot_cannot_be_decided(team_data):
    slot = make_slot(team_data["member"], team_data["manager"], remote=False)
    assert decide(team_data["manager"], slot).status_code == status.HTTP_400_BAD_REQUEST


def test_another_manager_does_not_see_the_slot(team_data):
    """404, not 403: the existence of the time slot is not confirmed."""
    slot = make_slot(team_data["member"], team_data["manager"])
    assert decide(ManagerFactory(), slot).status_code == status.HTTP_404_NOT_FOUND


def test_a_manager_cannot_decide_on_his_own_slot(team_data):
    """The manager declares their remote work; they do not request it."""
    manager = team_data["manager"]
    slot = make_slot(manager, AdminFactory())
    assert decide(manager, slot).status_code == status.HTTP_403_FORBIDDEN


def test_an_employee_gets_403(team_data):
    slot = make_slot(team_data["member"], team_data["manager"])
    assert decide(team_data["member"], slot).status_code == status.HTTP_403_FORBIDDEN


def test_unauthenticated_gets_401(team_data):
    slot = make_slot(team_data["member"], team_data["manager"])
    response = APIClient().patch(
        f"/api/v1/schedules/{slot.id}/remote/", {"status": "approved"}, format="json"
    )
    assert response.status_code == status.HTTP_401_UNAUTHORIZED


def test_an_invalid_status_is_rejected(team_data):
    slot = make_slot(team_data["member"], team_data["manager"])
    assert decide(team_data["manager"], slot, "pending").status_code == status.HTTP_400_BAD_REQUEST
