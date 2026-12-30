"""The company always keeps one active admin: nobody else can manage accounts."""

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.users.models import User
from apps.users.services import update_user
from apps.users.tests.factories import AdminFactory, UserFactory

pytestmark = pytest.mark.django_db
ME = "/api/v1/users/me/"


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


@pytest.mark.parametrize("way", ["own account", "deletion", "deactivation"])
def test_the_last_admin_cannot_leave(way):
    admin = AdminFactory()
    AdminFactory(is_active=False)
    client, detail = client_for(admin), f"/api/v1/users/{admin.pk}/"
    response = {
        "own account": lambda: client.delete(ME),
        "deletion": lambda: client.delete(detail),
        "deactivation": lambda: client.patch(detail, {"is_active": False}, format="json"),
    }[way]()

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert "dernier administrateur" in response.data["error"]["message"]
    admin.refresh_from_db()
    assert admin.is_active
    assert not AuditLog.objects.filter(entity_id=admin.pk).exists()


def test_the_last_admin_keeps_the_role():
    admin = AdminFactory()
    with pytest.raises(Exception, match="dernier administrateur"):
        update_user(user=admin, actor=None, role=User.Role.EMPLOYEE)
    admin.refresh_from_db()
    assert admin.role == User.Role.ADMIN


def test_an_admin_leaves_when_another_one_stays():
    first, second = AdminFactory(), AdminFactory()
    assert client_for(first).delete(ME).status_code == status.HTTP_204_NO_CONTENT
    assert client_for(second).delete(ME).status_code == status.HTTP_400_BAD_REQUEST


def test_an_admin_changes_the_role_of_another_one():
    first, second = AdminFactory(), AdminFactory()
    response = client_for(first).patch(
        f"/api/v1/admin/users/{second.pk}/role", {"role": "employee"}, format="json"
    )
    assert response.status_code == status.HTTP_200_OK


def test_an_employee_is_not_concerned():
    AdminFactory()
    assert client_for(UserFactory()).delete(ME).status_code == status.HTTP_204_NO_CONTENT
