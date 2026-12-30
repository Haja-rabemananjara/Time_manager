"""What the journal records for users, and above all what it never records."""

import datetime

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.users.models import User
from apps.users.services import anonymize_expired_users, set_user_active, update_user
from apps.users.tests.factories import AdminFactory, UserFactory

pytestmark = pytest.mark.django_db

FORBIDDEN = ("email", "phone", "password", "hash", "reason")


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def lines(user, action):
    return AuditLog.objects.filter(entity_id=user.id, action=action)


def test_changing_names_and_pole_is_journaled_by_field_name():
    admin, user = AdminFactory(), UserFactory(first_name="Ada", last_name="Lovelace")
    new_pole = next(value for value in User.Pole.values if value != user.pole)
    update_user(user=user, actor=admin, first_name="Grace", pole=new_pole)
    log = lines(user, AuditLog.Action.USER_UPDATED).get()
    assert log.actor == admin
    assert log.details == {"fields": ["first_name", "pole"]}
    assert "Grace" not in str(log.details)
    assert "Ada" not in str(log.details)


def test_an_unchanged_value_leaves_no_line():
    user = UserFactory(first_name="Ada")
    update_user(user=user, actor=AdminFactory(), first_name="Ada")
    assert not AuditLog.objects.exists()


def test_the_values_of_email_and_phone_never_reach_the_journal():
    admin, user = AdminFactory(), UserFactory(phone="0601020304")
    old_email = user.email
    update_user(
        user=user,
        actor=admin,
        first_name="Grace",
        phone="0699887766",
        email="someone-else@primebank.test",
    )
    log = lines(user, AuditLog.Action.USER_UPDATED).get()
    assert log.details == {"fields": ["email", "first_name"]}
    dump = str(log.details) + log.entity_type
    assert not any(word in log.details for word in FORBIDDEN)
    for secret in ("0601020304", "0699887766", "someone-else@primebank.test", old_email):
        assert secret not in dump


def test_changing_only_the_phone_leaves_no_line():
    user = UserFactory(phone="0601020304")
    update_user(user=user, actor=AdminFactory(), phone="0699887766")
    assert not AuditLog.objects.exists()


def test_role_and_names_changed_together_give_two_lines():
    admin, user = AdminFactory(), UserFactory()
    update_user(user=user, actor=admin, role=User.Role.MANAGER, last_name="Nouveau")
    assert lines(user, AuditLog.Action.ROLE_CHANGED).get().details == {
        "from": "employee",
        "to": "manager",
    }
    assert lines(user, AuditLog.Action.USER_UPDATED).get().details == {"fields": ["last_name"]}


def test_delete_request_records_a_deletion_by_the_actor():
    admin, user = AdminFactory(), UserFactory()
    response = client_for(admin).delete(f"/api/v1/users/{user.id}/")
    assert response.status_code == status.HTTP_204_NO_CONTENT
    log = lines(user, AuditLog.Action.USER_DELETED).get()
    assert log.actor == admin
    assert log.details == {"is_active": False}
    assert not lines(user, AuditLog.Action.USER_UPDATED).exists()


def test_deleting_my_own_account_records_a_deletion():
    user = UserFactory()
    response = client_for(user).delete("/api/v1/users/me/")
    assert response.status_code == status.HTTP_204_NO_CONTENT
    assert lines(user, AuditLog.Action.USER_DELETED).get().actor == user


def test_deactivating_through_an_update_is_an_update_not_a_deletion():
    admin, user = AdminFactory(), UserFactory()
    update_user(user=user, actor=admin, is_active=False)
    assert lines(user, AuditLog.Action.USER_UPDATED).get().details == {"is_active": False}
    assert not lines(user, AuditLog.Action.USER_DELETED).exists()


def test_reactivation_is_an_update():
    user = UserFactory(is_active=False)
    set_user_active(user=user, actor=AdminFactory(), is_active=True)
    assert lines(user, AuditLog.Action.USER_UPDATED).get().details == {"is_active": True}


def test_deleting_an_already_inactive_account_leaves_no_line():
    user = UserFactory(is_active=False)
    set_user_active(user=user, actor=AdminFactory(), is_active=False, deleted=True)
    assert not AuditLog.objects.exists()


def test_bulk_anonymization_gives_one_system_line_per_user():
    expired = []
    for _ in range(3):
        user = UserFactory(is_active=False)
        user.deactivated_at = timezone.now() - datetime.timedelta(days=6 * 365)
        user.save()
        expired.append(user)
    bystander = UserFactory()

    assert anonymize_expired_users() == 3

    logs = AuditLog.objects.filter(action=AuditLog.Action.USER_ANONYMIZED)
    assert logs.count() == 3
    assert {log.entity_id for log in logs} == {user.id for user in expired}
    assert all(log.actor is None for log in logs)
    assert not AuditLog.objects.filter(entity_id=bystander.id).exists()
