import datetime
from io import StringIO

from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.audit.models import AuditLog
from apps.clocks.models import Clock
from apps.system.models import SystemSettings
from apps.users.models import User
from apps.users.services import anonymize_expired_users, set_user_active
from apps.users.tests.factories import AdminFactory, UserFactory

FAST_HASHER = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def deactivated_since(days, **extra):
    user = UserFactory(phone="0601020304", is_active=False, **extra)
    user.deactivated_at = timezone.now() - datetime.timedelta(days=days)
    user.save()
    return user


@override_settings(PASSWORD_HASHERS=FAST_HASHER)
class DeactivationTests(TestCase):
    def test_deactivation_records_date_and_clears_phone(self):
        user = UserFactory(phone="0601020304")
        set_user_active(user=user, actor=None, is_active=False)
        user.refresh_from_db()
        self.assertFalse(user.is_active)
        self.assertIsNotNone(user.deactivated_at)
        self.assertEqual(user.phone, "")
        self.assertNotEqual(user.first_name, "")

    def test_reactivation_clears_date(self):
        user = deactivated_since(10)
        set_user_active(user=user, actor=None, is_active=True)
        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertIsNone(user.deactivated_at)


@override_settings(PASSWORD_HASHERS=FAST_HASHER)
class AnonymizeExpiredUsersTests(TestCase):
    def setUp(self):
        self.expired = deactivated_since(6 * 365)
        self.recent = deactivated_since(365)
        self.active = UserFactory()
        self.without_date = UserFactory(is_active=False)
        Clock.objects.create(user=self.expired, work_mode="remote")

    def test_only_accounts_past_the_delay_are_anonymized(self):
        self.assertEqual(anonymize_expired_users(), 1)
        self.expired.refresh_from_db()
        self.assertEqual(self.expired.email, f"anonymized-{self.expired.id}@deleted.local")
        self.assertEqual(self.expired.first_name, "")
        self.assertEqual(self.expired.last_name, "")
        self.assertIsNotNone(self.expired.deleted_at)
        self.assertFalse(self.expired.has_usable_password())
        for user in (self.recent, self.active, self.without_date):
            user.refresh_from_db()
            self.assertIsNone(user.deleted_at)

    def test_clocks_are_kept(self):
        anonymize_expired_users()
        self.assertEqual(Clock.objects.filter(user=self.expired).count(), 1)

    def test_anonymization_is_audited_as_system_action(self):
        anonymize_expired_users()
        log = AuditLog.objects.get(
            action=AuditLog.Action.USER_ANONYMIZED, entity_id=self.expired.id
        )
        self.assertIsNone(log.actor)

    def test_delay_comes_from_system_settings(self):
        settings = SystemSettings.load()
        settings.anonymize_after_years = 1
        settings.save()
        self.assertEqual(anonymize_expired_users(), 2)

    def test_running_twice_changes_nothing(self):
        anonymize_expired_users()
        self.assertEqual(anonymize_expired_users(), 0)

    def test_management_command(self):
        out = StringIO()
        call_command("anonymize_expired_users", stdout=out)
        self.assertIn("1 compte(s) anonymisé(s).", out.getvalue())


@override_settings(PASSWORD_HASHERS=FAST_HASHER)
class AnonymizedAccountApiTests(APITestCase):
    def test_admin_cannot_reactivate_anonymized_account(self):
        user = deactivated_since(6 * 365)
        anonymize_expired_users()
        self.client.force_authenticate(AdminFactory())
        response = self.client.patch(f"/api/v1/users/{user.id}/", {"is_active": True})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        user.refresh_from_db()
        self.assertFalse(user.is_active)

    def test_delete_me_records_deactivation_date(self):
        user = UserFactory()
        self.client.force_authenticate(user)
        response = self.client.delete("/api/v1/users/me/")
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        user.refresh_from_db()
        self.assertIsNotNone(user.deactivated_at)
        self.assertEqual(User.objects.filter(pk=user.pk).count(), 1)
