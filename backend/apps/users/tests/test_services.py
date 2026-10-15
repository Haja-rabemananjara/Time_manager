import shutil
import tempfile

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.audit.models import AuditLog
from apps.notifications.models import Notification, PushSubscription
from apps.users.models import User
from apps.users.services import (
    anonymize_user,
    create_user,
    set_user_active,
    update_user,
)
from apps.users.tests.factories import AdminFactory, UserFactory

pytestmark = pytest.mark.django_db

PASSWORD = "Un-mot-de-passe-solide-42"


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def media_root(settings):
    path = tempfile.mkdtemp()
    settings.MEDIA_ROOT = path
    yield path
    shutil.rmtree(path, ignore_errors=True)


def with_avatar(user):
    user.avatar = SimpleUploadedFile("photo.png", b"fake-image", content_type="image/png")
    user.save()
    return user


def test_create_user_without_password_generates_one():
    admin = AdminFactory()
    user = create_user(actor=admin, email="new@primebank.test", first_name="A", last_name="B")
    assert user.has_usable_password()
    assert hasattr(user, "preferences")
    notification = Notification.objects.get(user=user)
    assert notification.type == Notification.Type.ACCOUNT_CREATED
    assert notification.payload == {"password_generated": True}
    assert AuditLog.objects.filter(
        action=AuditLog.Action.USER_CREATED, entity_id=user.id, actor=admin
    ).exists()


def test_create_user_with_password_keeps_it():
    user = create_user(
        actor=None, email="new@primebank.test", first_name="A", last_name="B", password=PASSWORD
    )
    assert user.check_password(PASSWORD)
    assert Notification.objects.get(user=user).payload == {"password_generated": False}


def test_update_user_audits_role_change_only_when_role_changes():
    admin = AdminFactory()
    user = UserFactory()
    update_user(user=user, actor=admin, first_name="Nouveau")
    assert not AuditLog.objects.filter(action=AuditLog.Action.ROLE_CHANGED).exists()
    update_user(user=user, actor=admin, role=User.Role.MANAGER)
    log = AuditLog.objects.get(action=AuditLog.Action.ROLE_CHANGED, entity_id=user.id)
    assert log.details == {"from": "employee", "to": "manager"}


def test_update_user_can_deactivate():
    user = UserFactory()
    update_user(user=user, actor=AdminFactory(), is_active=False)
    user.refresh_from_db()
    assert not user.is_active
    assert user.deactivated_at is not None


def test_set_user_active_does_not_audit_when_nothing_changes():
    user = UserFactory()
    set_user_active(user=user, actor=None, is_active=True)
    assert not AuditLog.objects.exists()


def test_deactivation_deletes_avatar_file(media_root):
    user = with_avatar(UserFactory())
    storage, name = user.avatar.storage, user.avatar.name
    assert storage.exists(name)
    set_user_active(user=user, actor=None, is_active=False)
    user.refresh_from_db()
    assert not user.avatar
    assert not storage.exists(name)


def test_anonymize_user_erases_personal_data(media_root):
    user = with_avatar(UserFactory(phone="0601020304", microsoft_id="ms-123"))
    PushSubscription.objects.create(
        user=user, endpoint="https://push.test/1", p256dh_key="k", auth_key="a"
    )
    anonymize_user(user=user)
    user.refresh_from_db()
    assert user.email == f"anonymized-{user.id}@deleted.local"
    assert (user.first_name, user.last_name, user.phone) == ("", "", "")
    assert user.microsoft_id is None
    assert not user.avatar
    assert not user.is_active
    assert not user.has_usable_password()
    assert not PushSubscription.objects.filter(user=user).exists()


def test_anonymize_user_twice_changes_nothing():
    user = UserFactory()
    anonymize_user(user=user)
    first_date = User.objects.get(pk=user.pk).deleted_at
    anonymize_user(user=user)
    user.refresh_from_db()
    assert user.deleted_at == first_date
    assert AuditLog.objects.filter(action=AuditLog.Action.USER_ANONYMIZED).count() == 1
