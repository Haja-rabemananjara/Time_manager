import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

TODAY = datetime.date.today()


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def data():
    manager = ManagerFactory()
    other_manager = ManagerFactory()
    member = UserFactory()
    newcomer = UserFactory()
    support = Team.objects.create(name="Support", manager=manager)
    finance = Team.objects.create(name="Finance", manager=other_manager)
    TeamMembership.objects.create(team=support, user=member, joined_at=TODAY)
    return {
        "admin": AdminFactory(),
        "manager": manager,
        "member": member,
        "newcomer": newcomer,
        "support": support,
        "finance": finance,
    }


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def members_url(team):
    return f"/api/v1/teams/{team.id}/members/"


def member_url(team, user):
    return f"/api/v1/teams/{team.id}/members/{user.id}/"


def active_members(team):
    return set(team.memberships.filter(left_at__isnull=True).values_list("user_id", flat=True))


class TestAddMember:
    def test_anonymous_gets_401(self, data):
        response = APIClient().post(members_url(data["support"]), {})
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_manager_adds_member_to_his_team(self, data):
        response = client_for(data["manager"]).post(
            members_url(data["support"]), {"user_id": str(data["newcomer"].id)}
        )
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["user"]["id"] == str(data["newcomer"].id)
        assert response.data["joined_at"] == TODAY.isoformat()
        assert response.data["left_at"] is None
        assert data["newcomer"].id in active_members(data["support"])
        log = AuditLog.objects.get(action=AuditLog.Action.TEAM_MEMBERSHIP_CHANGED)
        assert log.details == {"user": str(data["newcomer"].id), "change": "added"}

    def test_admin_adds_member_to_any_team(self, data):
        response = client_for(data["admin"]).post(
            members_url(data["finance"]), {"user_id": str(data["newcomer"].id)}
        )
        assert response.status_code == status.HTTP_201_CREATED

    def test_manager_gets_403_on_another_team(self, data):
        response = client_for(data["manager"]).post(
            members_url(data["finance"]), {"user_id": str(data["newcomer"].id)}
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN
        assert not data["finance"].memberships.exists()

    def test_employee_gets_403(self, data):
        response = client_for(data["member"]).post(
            members_url(data["support"]), {"user_id": str(data["newcomer"].id)}
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_current_member_cannot_be_added_twice(self, data):
        response = client_for(data["manager"]).post(
            members_url(data["support"]), {"user_id": str(data["member"].id)}
        )
        assert response.status_code == status.HTTP_409_CONFLICT

    def test_inactive_user_is_rejected(self, data):
        data["newcomer"].is_active = False
        data["newcomer"].save()
        response = client_for(data["manager"]).post(
            members_url(data["support"]), {"user_id": str(data["newcomer"].id)}
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_unknown_team_gets_404(self, data):
        response = client_for(data["admin"]).post(
            "/api/v1/teams/not-a-uuid/members/", {"user_id": str(data["newcomer"].id)}
        )
        assert response.status_code == status.HTTP_404_NOT_FOUND


class TestRemoveMember:
    def test_manager_removes_member_and_history_is_kept(self, data):
        response = client_for(data["manager"]).delete(member_url(data["support"], data["member"]))
        assert response.status_code == status.HTTP_204_NO_CONTENT
        membership = TeamMembership.objects.get(team=data["support"], user=data["member"])
        assert membership.left_at == TODAY
        assert active_members(data["support"]) == set()
        log = AuditLog.objects.get(action=AuditLog.Action.TEAM_MEMBERSHIP_CHANGED)
        assert log.details["change"] == "removed"

    def test_manager_gets_403_on_another_team(self, data):
        TeamMembership.objects.create(team=data["finance"], user=data["newcomer"], joined_at=TODAY)
        response = client_for(data["manager"]).delete(member_url(data["finance"], data["newcomer"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN
        assert active_members(data["finance"]) == {data["newcomer"].id}

    def test_non_member_gets_404(self, data):
        response = client_for(data["manager"]).delete(member_url(data["support"], data["newcomer"]))
        assert response.status_code == status.HTTP_404_NOT_FOUND

    def test_removed_member_can_join_again(self, data):
        client = client_for(data["manager"])
        client.delete(member_url(data["support"], data["member"]))
        response = client.post(members_url(data["support"]), {"user_id": str(data["member"].id)})
        assert response.status_code == status.HTTP_201_CREATED
        assert TeamMembership.objects.filter(team=data["support"], user=data["member"]).count() == 2


class TestListMembers:
    def test_anonymous_gets_401(self, data):
        response = APIClient().get(members_url(data["support"]))
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_employee_gets_403(self, data):
        response = client_for(data["member"]).get(members_url(data["support"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_manager_of_another_team_gets_403(self, data):
        response = client_for(data["manager"]).get(members_url(data["finance"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_manager_lists_current_members(self, data):
        response = client_for(data["manager"]).get(members_url(data["support"]))
        assert response.status_code == status.HTTP_200_OK
        assert [m["user"]["id"] for m in response.json()] == [str(data["member"].id)]

    def test_admin_lists_any_team(self, data):
        response = client_for(data["admin"]).get(members_url(data["finance"]))
        assert response.status_code == status.HTTP_200_OK
        assert response.json() == []
