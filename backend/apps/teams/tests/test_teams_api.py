import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.teams.models import Team, TeamMembership
from apps.teams.views import TeamViewSet
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/teams/"
TODAY = datetime.date.today()


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def data():
    admin = AdminFactory()
    manager = ManagerFactory()
    other_manager = ManagerFactory()
    member = UserFactory()
    former = UserFactory()
    outsider = UserFactory()
    support = Team.objects.create(name="Support", manager=manager)
    finance = Team.objects.create(name="Finance", manager=other_manager)
    TeamMembership.objects.create(team=support, user=member, joined_at=TODAY)
    TeamMembership.objects.create(team=support, user=former, joined_at=TODAY, left_at=TODAY)
    return {
        "admin": admin,
        "manager": manager,
        "other_manager": other_manager,
        "member": member,
        "outsider": outsider,
        "support": support,
        "finance": finance,
    }


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def detail(team):
    return f"{URL}{team.id}/"


def names(response):
    return {row["name"] for row in response.data["results"]}


class TestList:
    def test_anonymous_gets_401(self, data):
        assert APIClient().get(URL).status_code == status.HTTP_401_UNAUTHORIZED

    def test_admin_sees_all_teams_with_active_member_count(self, data):
        response = client_for(data["admin"]).get(URL)
        assert response.status_code == status.HTTP_200_OK
        counts = {row["name"]: row["member_count"] for row in response.data["results"]}
        assert counts == {"Support": 1, "Finance": 0}

    def test_manager_sees_only_his_teams(self, data):
        response = client_for(data["manager"]).get(URL)
        assert names(response) == {"Support"}
        assert response.data["results"][0]["manager"]["id"] == str(data["manager"].id)

    def test_employee_sees_only_his_teams(self, data):
        assert names(client_for(data["member"]).get(URL)) == {"Support"}
        assert names(client_for(data["outsider"]).get(URL)) == set()

    def test_manager_cannot_open_another_team(self, data):
        response = client_for(data["manager"]).get(detail(data["finance"]))
        assert response.status_code == status.HTTP_404_NOT_FOUND


class TestCreate:
    def payload(self, manager, name="Marketing"):
        return {"name": name, "description": "Campagnes", "manager_id": str(manager.id)}

    def test_admin_creates_team(self, data):
        response = client_for(data["admin"]).post(URL, self.payload(data["manager"]))
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["manager"]["id"] == str(data["manager"].id)
        assert response.data["member_count"] == 0

    @pytest.mark.parametrize("role", ["manager", "member"])
    def test_non_admin_gets_403(self, data, role):
        response = client_for(data[role]).post(URL, self.payload(data["manager"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_employee_cannot_be_manager(self, data):
        response = client_for(data["admin"]).post(URL, self.payload(data["member"]))
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert not Team.objects.filter(name="Marketing").exists()

    def test_duplicate_name_is_rejected(self, data):
        response = client_for(data["admin"]).post(URL, self.payload(data["manager"], "Support"))
        assert response.status_code == status.HTTP_400_BAD_REQUEST


class TestUpdate:
    def test_manager_updates_his_team(self, data):
        response = client_for(data["manager"]).patch(
            detail(data["support"]), {"description": "Service client"}
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data["description"] == "Service client"
        assert response.data["member_count"] == 1

    def test_manager_cannot_change_the_manager(self, data):
        response = client_for(data["manager"]).patch(
            detail(data["support"]), {"manager_id": str(data["other_manager"].id)}
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_manager_cannot_update_another_team(self, data):
        response = client_for(data["manager"]).patch(detail(data["finance"]), {"name": "X"})
        assert response.status_code == status.HTTP_404_NOT_FOUND

    def test_employee_gets_403(self, data):
        response = client_for(data["member"]).patch(detail(data["support"]), {"name": "X"})
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_admin_reassigns_manager_and_it_is_audited(self, data):
        response = client_for(data["admin"]).patch(
            detail(data["support"]), {"manager_id": str(data["other_manager"].id)}
        )
        assert response.status_code == status.HTTP_200_OK
        log = AuditLog.objects.get(action=AuditLog.Action.TEAM_MANAGER_REASSIGNED)
        assert log.entity_id == data["support"].id
        assert log.details["to"] == str(data["other_manager"].id)

    def test_same_manager_is_not_audited(self, data):
        client_for(data["admin"]).patch(
            detail(data["support"]), {"manager_id": str(data["manager"].id)}
        )
        assert not AuditLog.objects.exists()

    def test_put_is_not_allowed(self, data):
        response = client_for(data["admin"]).put(detail(data["support"]), {})
        assert response.status_code == status.HTTP_405_METHOD_NOT_ALLOWED


class TestDelete:
    def test_manager_gets_403(self, data):
        response = client_for(data["manager"]).delete(detail(data["finance"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_team_with_active_members_is_kept(self, data):
        response = client_for(data["admin"]).delete(detail(data["support"]))
        assert response.status_code == status.HTTP_409_CONFLICT
        assert Team.objects.filter(pk=data["support"].pk).exists()

    def test_admin_deletes_empty_team(self, data):
        response = client_for(data["admin"]).delete(detail(data["finance"]))
        assert response.status_code == status.HTTP_204_NO_CONTENT
        assert not Team.objects.filter(pk=data["finance"].pk).exists()

    def test_deletion_is_journaled_with_its_actor(self, data):
        client_for(data["admin"]).delete(detail(data["finance"]))
        log = AuditLog.objects.get(action=AuditLog.Action.TEAM_DELETED)
        assert log.actor == data["admin"]
        assert log.entity_id == data["finance"].id

    def test_refused_deletion_leaves_no_trace_in_the_journal(self, data):
        response = client_for(data["admin"]).delete(detail(data["support"]))
        assert response.status_code == status.HTTP_409_CONFLICT
        assert not AuditLog.objects.exists()

    def test_refused_deletion_by_a_manager_leaves_no_trace(self, data):
        client_for(data["manager"]).delete(detail(data["finance"]))
        assert not AuditLog.objects.exists()


class TestAudit:
    def test_creation_is_journaled_with_its_actor(self, data):
        response = client_for(data["admin"]).post(
            URL, {"name": "Marketing", "manager_id": str(data["manager"].id)}
        )
        log = AuditLog.objects.get(action=AuditLog.Action.TEAM_CREATED)
        assert log.actor == data["admin"]
        assert str(log.entity_id) == response.data["id"]
        assert log.details == {"manager": str(data["manager"].id)}

    def test_refused_creation_leaves_no_trace(self, data):
        client_for(data["admin"]).post(URL, {"name": "Support", "manager_id": "x"})
        assert not AuditLog.objects.exists()

    def test_name_and_description_changes_are_journaled_by_field_name(self, data):
        client_for(data["manager"]).patch(
            detail(data["support"]), {"name": "Service client", "description": "Nouveau"}
        )
        log = AuditLog.objects.get(action=AuditLog.Action.TEAM_UPDATED)
        assert log.actor == data["manager"]
        assert log.entity_id == data["support"].id
        assert log.details == {"fields": ["name", "description"]}
        assert "Service client" not in str(log.details)

    def test_an_unchanged_value_leaves_no_line(self, data):
        client_for(data["manager"]).patch(detail(data["support"]), {"name": "Support"})
        assert not AuditLog.objects.exists()

    def test_manager_and_name_changed_together_give_two_lines(self, data):
        client_for(data["admin"]).patch(
            detail(data["support"]),
            {"name": "Autre", "manager_id": str(data["other_manager"].id)},
        )
        actions = set(AuditLog.objects.values_list("action", flat=True))
        assert actions == {
            AuditLog.Action.TEAM_MANAGER_REASSIGNED,
            AuditLog.Action.TEAM_UPDATED,
        }


def test_queryset_is_empty_for_schema_generation():
    view = TeamViewSet()
    view.swagger_fake_view = True
    assert view.get_queryset().count() == 0
