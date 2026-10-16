# pyright: reportAttributeAccessIssue=false

import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.users.services import anonymize_user, set_user_active
from apps.users.tests.factories import UserFactory

FAST_HASHER = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def _with_avatar(user):
    """Attach a dummy avatar file to a user (storage content is irrelevant)."""
    user.avatar = SimpleUploadedFile("avatar.png", b"x", content_type="image/png")
    user.save()
    return user


@override_settings(PASSWORD_HASHERS=FAST_HASHER, MEDIA_ROOT=tempfile.mkdtemp())
class UserServicesEdgeCaseTests(TestCase):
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
