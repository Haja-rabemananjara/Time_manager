# pyright: reportAttributeAccessIssue=false

import tempfile

from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.notifications.models import Notification, PushSubscription
from apps.users.models import User, UserPreferences
from apps.users.services import anonymize_user, create_user, set_user_active, update_user
from apps.users.tests.factories import AdminFactory, UserFactory

FAST_HASHER = ["django.contrib.auth.hashers.MD5PasswordHasher"]
PASSWORD = "Un-mot-de-passe-solide-42"


def _with_avatar(user):
    """Attach a dummy avatar file to a user (storage content is irrelevant)."""
    user.avatar = SimpleUploadedFile("avatar.png", b"x", content_type="image/png")
    user.save()
    return user


def _with_wallpaper(user, chosen="custom"):
    """Attach an imported wallpaper to a user (storage content is irrelevant)."""
    preferences = UserPreferences.objects.create(user=user, wallpaper=chosen)
    preferences.wallpaper_image = SimpleUploadedFile("fond.webp", b"x")
    preferences.save()
    return preferences


@override_settings(PASSWORD_HASHERS=FAST_HASHER, MEDIA_ROOT=tempfile.mkdtemp())
class UserServicesEdgeCaseTests(TestCase):
    def test_deactivating_removes_the_imported_wallpaper(self):
        user = UserFactory()
        preferences = _with_wallpaper(user)
        storage, name = preferences.wallpaper_image.storage, preferences.wallpaper_image.name

        set_user_active(user=user, actor=None, is_active=False)

        preferences.refresh_from_db()
        self.assertFalse(preferences.wallpaper_image)
        self.assertEqual(preferences.wallpaper, "none")
        self.assertFalse(storage.exists(name))

    def test_anonymizing_removes_the_wallpaper_and_keeps_a_catalogue_choice(self):
        user = UserFactory()
        preferences = _with_wallpaper(user, chosen="forest")

        anonymize_user(user=user)

        preferences.refresh_from_db()
        self.assertFalse(preferences.wallpaper_image)
        self.assertEqual(preferences.wallpaper, "forest")

    def test_deactivating_without_preferences_or_image_is_harmless(self):
        lonely, plain = UserFactory(), UserFactory()
        UserPreferences.objects.create(user=plain)

        set_user_active(user=lonely, actor=None, is_active=False)
        set_user_active(user=plain, actor=None, is_active=False)

        self.assertFalse(UserPreferences.objects.filter(user=lonely).exists())

    def test_deactivating_user_with_avatar_removes_it(self):
        user = _with_avatar(UserFactory())
        self.assertTrue(user.avatar)

        set_user_active(user=user, actor=None, is_active=False)

        user.refresh_from_db()
        self.assertFalse(user.is_active)
        self.assertFalse(user.avatar)

    def test_anonymize_is_noop_when_already_deleted(self):
        user = UserFactory()
        user.deleted_at = timezone.now()
        user.save()
        original_email = user.email

        result = anonymize_user(user=user)

        self.assertEqual(result.email, original_email)
        self.assertNotIn("anonymized-", result.email)

    def test_anonymizing_user_with_avatar_removes_it(self):
        user = _with_avatar(UserFactory())

        anonymize_user(user=user)

        user.refresh_from_db()
        self.assertFalse(user.avatar)
        self.assertEqual(user.email, f"anonymized-{user.id}@deleted.local")


@override_settings(PASSWORD_HASHERS=FAST_HASHER)
class UserServicesTests(TestCase):
    def test_create_user_without_password_generates_one(self):
        admin = AdminFactory()

        user = create_user(actor=admin, email="new@primebank.test", first_name="A", last_name="B")

        self.assertTrue(user.has_usable_password())
        self.assertTrue(hasattr(user, "preferences"))
        notification = Notification.objects.get(user=user)
        self.assertEqual(notification.type, Notification.Type.ACCOUNT_CREATED)
        self.assertTrue(notification.payload["password_generated"])
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditLog.Action.USER_CREATED, entity_id=user.id, actor=admin
            ).exists()
        )

    def test_create_user_with_password_keeps_it(self):
        user = create_user(
            actor=None,
            email="new@primebank.test",
            first_name="A",
            last_name="B",
            password=PASSWORD,
        )

        self.assertTrue(user.check_password(PASSWORD))
        self.assertFalse(Notification.objects.get(user=user).payload["password_generated"])

    def test_update_user_audits_role_change_only_when_role_changes(self):
        admin = AdminFactory()
        user = UserFactory()

        update_user(user=user, actor=admin, first_name="Nouveau")
        self.assertFalse(AuditLog.objects.filter(action=AuditLog.Action.ROLE_CHANGED).exists())

        update_user(user=user, actor=admin, role=User.Role.MANAGER)
        log = AuditLog.objects.get(action=AuditLog.Action.ROLE_CHANGED, entity_id=user.id)
        self.assertEqual(log.details, {"from": "employee", "to": "manager"})

    def test_update_user_can_deactivate(self):
        user = UserFactory()

        update_user(user=user, actor=AdminFactory(), is_active=False)

        user.refresh_from_db()
        self.assertFalse(user.is_active)
        self.assertIsNotNone(user.deactivated_at)

    def test_set_user_active_does_not_audit_when_nothing_changes(self):
        user = UserFactory()

        set_user_active(user=user, actor=None, is_active=True)

        self.assertFalse(AuditLog.objects.exists())

    def test_anonymize_user_erases_personal_data(self):
        user = UserFactory(phone="0601020304", microsoft_id="ms-123")
        PushSubscription.objects.create(
            user=user, endpoint="https://push.test/1", p256dh_key="k", auth_key="a"
        )

        anonymize_user(user=user)

        user.refresh_from_db()
        self.assertEqual((user.first_name, user.last_name, user.phone), ("", "", ""))
        self.assertIsNone(user.microsoft_id)
        self.assertFalse(user.is_active)
        self.assertFalse(user.has_usable_password())
        self.assertFalse(PushSubscription.objects.filter(user=user).exists())

    def test_create_user_sends_a_welcome_email(self):
        """The welcome notification must actually leave as an e-mail."""
        with self.captureOnCommitCallbacks(execute=True):
            user = create_user(
                actor=AdminFactory(),
                email="welcome@primebank.test",
                first_name="A",
                last_name="B",
            )

        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [user.email])
        self.assertIn("PrimeBank", mail.outbox[0].subject)
