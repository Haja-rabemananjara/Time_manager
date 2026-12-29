import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.notifications.models import Notification
from apps.teams.models import Team
from apps.users.models import User
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

BOOTSTRAP_URL = "/api/v1/admin/bootstrap"


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def role_url(user):
    return f"/api/v1/admin/users/{user.id}/role"


def manager_url(team):
    return f"/api/v1/admin/teams/{team.id}/manager"


class TestBootstrap:
    payload = {"email": "first.manager@primebank.com", "first_name": "Ada", "last_name": "Byron"}

    def test_anonymous_gets_401(self):
        response = APIClient().post(BOOTSTRAP_URL, self.payload, format="json")
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_employee_gets_403(self):
        response = client_for(UserFactory()).post(BOOTSTRAP_URL, self.payload, format="json")
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_admin_creates_first_manager_and_audit_line(self):
        admin = AdminFactory()
        payload = {**self.payload, "role": "admin"}
        response = client_for(admin).post(BOOTSTRAP_URL, payload, format="json")
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["role"] == User.Role.MANAGER
        logs = AuditLog.objects.filter(
            actor=admin, action=AuditLog.Action.USER_CREATED, entity_id=response.data["id"]
        )
        assert logs.count() == 1

    def test_second_bootstrap_gets_409(self):
        ManagerFactory()
        response = client_for(AdminFactory()).post(BOOTSTRAP_URL, self.payload, format="json")
        assert response.status_code == status.HTTP_409_CONFLICT
        assert response.data["error"]["code"] == "conflict"


class TestRoleChange:
    def test_anonymous_gets_401(self):
        response = APIClient().patch(role_url(UserFactory()), {"role": "manager"}, format="json")
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_manager_gets_403(self):
        client = client_for(ManagerFactory())
        response = client.patch(role_url(UserFactory()), {"role": "manager"}, format="json")
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_admin_promotes_employee_and_audit_line(self):
        admin, user = AdminFactory(), UserFactory()
        response = client_for(admin).patch(role_url(user), {"role": "manager"}, format="json")
        assert response.status_code == status.HTTP_200_OK
        assert response.data["role"] == User.Role.MANAGER
        log = AuditLog.objects.get(action=AuditLog.Action.ROLE_CHANGED, entity_id=user.id)
        assert log.actor == admin
        assert log.details == {"from": "employee", "to": "manager"}

    def test_the_person_is_told_of_their_new_role(self):
        user = UserFactory()
        client_for(AdminFactory()).patch(role_url(user), {"role": "manager"}, format="json")
        note = Notification.objects.get(user=user, type=Notification.Type.ROLE_CHANGED)
        assert note.body == "Votre rôle est désormais : Manager."

    def test_no_notification_when_the_role_stays(self):
        user = UserFactory()
        client_for(AdminFactory()).patch(role_url(user), {"role": "employee"}, format="json")
        assert not Notification.objects.filter(user=user, type="role_changed").exists()

    def test_unknown_role_gets_400(self):
        client = client_for(AdminFactory())
        response = client.patch(role_url(UserFactory()), {"role": "boss"}, format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_admin_cannot_change_own_role(self):
        admin = AdminFactory()
        response = client_for(admin).patch(role_url(admin), {"role": "employee"}, format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_demoting_a_team_leader_gets_409(self):
        manager = ManagerFactory()
        Team.objects.create(name="Support", manager=manager)
        client = client_for(AdminFactory())
        response = client.patch(role_url(manager), {"role": "employee"}, format="json")
        assert response.status_code == status.HTTP_409_CONFLICT
        manager.refresh_from_db()
        assert manager.role == User.Role.MANAGER

    def test_anonymized_user_gets_404(self):
        user = UserFactory(deleted_at=timezone.now())
        client = client_for(AdminFactory())
        response = client.patch(role_url(user), {"role": "manager"}, format="json")
        assert response.status_code == status.HTTP_404_NOT_FOUND


class TestTeamManager:
    @pytest.fixture
    def team(self):
        return Team.objects.create(name="Support", manager=ManagerFactory())

    def test_anonymous_gets_401(self, team):
        payload = {"manager_id": str(ManagerFactory().id)}
        response = APIClient().patch(manager_url(team), payload, format="json")
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_manager_gets_403(self, team):
        payload = {"manager_id": str(ManagerFactory().id)}
        response = client_for(team.manager).patch(manager_url(team), payload, format="json")
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_admin_reassigns_manager_and_audit_line(self, team):
        admin, new_manager = AdminFactory(), ManagerFactory()
        old_manager_id = team.manager_id
        payload = {"manager_id": str(new_manager.id)}
        response = client_for(admin).patch(manager_url(team), payload, format="json")
        assert response.status_code == status.HTTP_200_OK
        assert response.data["manager"]["id"] == str(new_manager.id)
        assert response.data["member_count"] == 0
        log = AuditLog.objects.get(
            action=AuditLog.Action.TEAM_MANAGER_REASSIGNED, entity_id=team.id
        )
        assert log.details == {"from": str(old_manager_id), "to": str(new_manager.id)}

    def test_employee_cannot_become_manager(self, team):
        payload = {"manager_id": str(UserFactory().id)}
        response = client_for(AdminFactory()).patch(manager_url(team), payload, format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST
