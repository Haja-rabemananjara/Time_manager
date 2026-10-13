import pytest

from apps.users.models import User
from apps.users.services import set_user_active
from apps.users.views import UserViewSet

pytestmark = pytest.mark.django_db

PASSWORD = "Str0ng-pass-123!"


def test_create_user_requires_email():
    with pytest.raises(ValueError):
        User.objects.create_user(email="", password=PASSWORD, first_name="A", last_name="B")


def test_create_user_normalizes_email_and_hashes_password():
    user = User.objects.create_user(
        email="A.B@Example.COM", password=PASSWORD, first_name="A", last_name="B"
    )
    assert user.email == "A.B@example.com"
    assert user.check_password(PASSWORD)
    assert user.is_active


def test_create_superuser_sets_flags_and_admin_role():
    admin = User.objects.create_superuser(
        email="root@example.com", password=PASSWORD, first_name="R", last_name="T"
    )
    assert admin.is_staff and admin.is_superuser
    assert admin.role == "admin"


def test_create_superuser_rejects_is_staff_false():
    with pytest.raises(ValueError):
        User.objects.create_superuser(
            email="a@example.com",
            password=PASSWORD,
            first_name="A",
            last_name="B",
            is_staff=False,
        )


def test_create_superuser_rejects_is_superuser_false():
    with pytest.raises(ValueError):
        User.objects.create_superuser(
            email="b@example.com",
            password=PASSWORD,
            first_name="A",
            last_name="B",
            is_superuser=False,
        )


def test_set_user_active_is_noop_when_state_unchanged():
    user = User.objects.create_user(
        email="c@example.com", password=PASSWORD, first_name="A", last_name="B"
    )
    assert set_user_active(user=user, actor=user, is_active=True) is user


def test_user_viewset_queryset_is_empty_for_swagger_schema_generation():
    view = UserViewSet()
    view.swagger_fake_view = True
    assert view.get_queryset().count() == 0
