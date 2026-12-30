# pyright: reportAttributeAccessIssue=false

from datetime import UTC, datetime, timedelta
from unittest import mock

import pyotp
from django.core import mail, signing
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.audit.models import AuditLog
from apps.authentication import mfa
from apps.authentication.models import RecoveryCode, Session, TotpDevice
from apps.notifications.models import Notification
from apps.users.tests.factories import UserFactory

PASSWORD = "TestPass123!"
NOW = datetime(2026, 12, 30, 12, 0, 10, tzinfo=UTC)


class FrozenClock:
    """Every test reads the same instant, so a step never turns mid-test."""

    def setUp(self):
        patcher = mock.patch("django.utils.timezone.now", return_value=NOW)
        patcher.start()
        self.addCleanup(patcher.stop)
        super().setUp()


def secret_of(user) -> str:
    return mfa._decrypt(TotpDevice.objects.get(user=user).encrypted_secret)


def code_of(user, shift: int = 0) -> str:
    return pyotp.TOTP(secret_of(user)).at(NOW + timedelta(seconds=shift))


def enable(user) -> list[str]:
    mfa.start_setup(user)
    return mfa.confirm_setup(user, code_of(user))


def next_step_code(user) -> str:
    return code_of(user, mfa.STEP_SECONDS)


class SecretStorageTests(FrozenClock, TestCase):
    def test_the_secret_is_never_stored_in_clear(self):
        user = UserFactory()
        uri = mfa.start_setup(user)
        secret = pyotp.parse_uri(uri).secret
        stored = TotpDevice.objects.get(user=user).encrypted_secret
        self.assertNotIn(secret, stored)
        self.assertEqual(mfa._decrypt(stored), secret)

    @override_settings(MFA_ENCRYPTION_KEY="")
    def test_without_a_key_one_is_derived_from_the_secret_key(self):
        self.assertEqual(mfa._decrypt(mfa._encrypt("abc")), "abc")

    def test_the_address_names_the_app_and_the_user(self):
        user = UserFactory(email="haja@primebank.com")
        uri = mfa.start_setup(user)
        self.assertIn("Time%20Manager", uri)
        self.assertIn("haja%40primebank.com", uri)


class SetupTests(FrozenClock, TestCase):
    def setUp(self):
        super().setUp()
        self.user = UserFactory()

    def test_a_started_setup_is_not_active(self):
        mfa.start_setup(self.user)
        self.assertFalse(mfa.is_enabled(self.user))

    def test_starting_again_replaces_the_secret(self):
        mfa.start_setup(self.user)
        first = secret_of(self.user)
        mfa.start_setup(self.user)
        self.assertNotEqual(secret_of(self.user), first)
        self.assertEqual(TotpDevice.objects.filter(user=self.user).count(), 1)

    def test_a_right_code_activates_and_gives_eight_recovery_codes(self):
        codes = enable(self.user)
        self.assertTrue(mfa.is_enabled(self.user))
        self.assertEqual(len(codes), mfa.RECOVERY_COUNT)
        self.assertEqual(len(set(codes)), mfa.RECOVERY_COUNT)
        self.assertEqual(mfa.recovery_codes_left(self.user), mfa.RECOVERY_COUNT)

    def test_recovery_codes_are_stored_hashed(self):
        codes = enable(self.user)
        stored = set(RecoveryCode.objects.values_list("code_hash", flat=True))
        self.assertTrue(stored.isdisjoint(codes))

    def test_a_wrong_code_activates_nothing(self):
        mfa.start_setup(self.user)
        with self.assertRaises(mfa.ValidationError):
            mfa.confirm_setup(self.user, "000000")
        self.assertFalse(mfa.is_enabled(self.user))

    def test_confirming_without_a_started_setup_is_refused(self):
        with self.assertRaises(mfa.ValidationError):
            mfa.confirm_setup(self.user, "123456")

    def test_an_active_app_cannot_be_replaced_without_disabling_it(self):
        enable(self.user)
        with self.assertRaises(mfa.ValidationError):
            mfa.start_setup(self.user)

    def test_activation_is_audited_and_announced(self):
        with self.captureOnCommitCallbacks(execute=True):
            enable(self.user)
        line = AuditLog.objects.get(action="mfa_changed")
        self.assertEqual(line.details, {"change": "enabled"})
        self.assertEqual(line.entity_id, self.user.id)
        self.assertTrue(Notification.objects.filter(user=self.user, type="mfa_enabled").exists())
        self.assertEqual(len(mail.outbox), 1)


class CodeTests(FrozenClock, TestCase):
    def setUp(self):
        super().setUp()
        self.user = UserFactory()
        self.recovery = enable(self.user)

    def test_a_code_of_the_next_step_is_accepted_once(self):
        code = next_step_code(self.user)
        self.assertTrue(mfa.check_code(self.user, code))
        self.assertFalse(mfa.check_code(self.user, code))

    def test_a_code_already_used_at_activation_is_refused(self):
        self.assertFalse(mfa.check_code(self.user, code_of(self.user)))

    def test_a_code_too_old_is_refused(self):
        self.assertFalse(mfa.check_code(self.user, code_of(self.user, -3 * mfa.STEP_SECONDS)))

    def test_spaces_in_the_code_are_ignored(self):
        code = next_step_code(self.user)
        self.assertTrue(mfa.check_code(self.user, f" {code[:3]} {code[3:]} "))

    def test_letters_are_not_a_code(self):
        self.assertFalse(mfa.check_code(self.user, "abcdef"))

    def test_a_recovery_code_works_once(self):
        code = self.recovery[0]
        self.assertTrue(mfa.check_code(self.user, code.upper()))
        self.assertFalse(mfa.check_code(self.user, code))
        self.assertEqual(mfa.recovery_codes_left(self.user), mfa.RECOVERY_COUNT - 1)

    def test_a_used_recovery_code_is_audited_and_announced(self):
        with self.captureOnCommitCallbacks(execute=True):
            mfa.check_code(self.user, self.recovery[0])
        notification = Notification.objects.get(user=self.user, type="mfa_recovery_code_used")
        self.assertIn("7", notification.body)
        self.assertTrue(AuditLog.objects.filter(details={"change": "recovery_code_used"}).exists())

    def test_without_an_active_app_no_code_is_valid(self):
        other = UserFactory()
        self.assertFalse(mfa.check_code(other, "123456"))

    def test_new_recovery_codes_replace_the_old_ones(self):
        new = mfa.regenerate_recovery_codes(self.user, next_step_code(self.user))
        self.assertFalse(mfa.check_code(self.user, self.recovery[1]))
        self.assertTrue(mfa.check_code(self.user, new[0]))

    def test_new_recovery_codes_need_a_valid_code(self):
        with self.assertRaises(mfa.ValidationError):
            mfa.regenerate_recovery_codes(self.user, "000000")


class DisableTests(FrozenClock, TestCase):
    def setUp(self):
        super().setUp()
        self.user = UserFactory(password=PASSWORD)
        enable(self.user)

    def test_password_and_code_disable_everything(self):
        with self.captureOnCommitCallbacks(execute=True):
            mfa.disable(self.user, PASSWORD, next_step_code(self.user))
        self.assertFalse(TotpDevice.objects.filter(user=self.user).exists())
        self.assertFalse(RecoveryCode.objects.filter(user=self.user).exists())
        self.assertTrue(AuditLog.objects.filter(details={"change": "disabled"}).exists())
        self.assertTrue(Notification.objects.filter(user=self.user, type="mfa_disabled").exists())

    def test_a_wrong_password_keeps_it_on(self):
        with self.assertRaises(mfa.ValidationError):
            mfa.disable(self.user, "nope", next_step_code(self.user))
        self.assertTrue(mfa.is_enabled(self.user))

    def test_a_wrong_code_keeps_it_on(self):
        with self.assertRaises(mfa.ValidationError):
            mfa.disable(self.user, PASSWORD, "000000")
        self.assertTrue(mfa.is_enabled(self.user))


class LoginTokenTests(FrozenClock, TestCase):
    def test_a_token_gives_back_its_user(self):
        user = UserFactory()
        self.assertEqual(mfa.user_for_login_token(mfa.issue_login_token(user)), user)

    def test_a_forged_token_is_refused(self):
        with self.assertRaises(mfa.LoginTokenInvalid):
            mfa.user_for_login_token("forged")

    def test_a_token_signed_for_something_else_is_refused(self):
        user = UserFactory()
        with self.assertRaises(mfa.LoginTokenInvalid):
            mfa.user_for_login_token(signing.dumps({"uid": str(user.pk)}))

    def test_a_token_without_user_is_refused(self):
        token = signing.dumps({}, salt=mfa.TOKEN_SALT)
        with self.assertRaises(mfa.LoginTokenInvalid):
            mfa.user_for_login_token(token)

    def test_an_expired_token_is_refused(self):
        token = mfa.issue_login_token(UserFactory())
        with (
            mock.patch("django.core.signing.time.time", return_value=10**12),
            self.assertRaises(mfa.LoginTokenInvalid),
        ):
            mfa.user_for_login_token(token)

    def test_a_deactivated_user_is_refused(self):
        user = UserFactory(is_active=False)
        with self.assertRaises(mfa.LoginTokenInvalid):
            mfa.user_for_login_token(mfa.issue_login_token(user))


class TwoStepLoginApiTests(FrozenClock, APITestCase):
    def setUp(self):
        super().setUp()
        self.user = UserFactory(password=PASSWORD)
        self.recovery = enable(self.user)

    def password_step(self):
        return self.client.post(
            reverse("auth-login"),
            {"email": self.user.email, "password": PASSWORD},
            format="json",
        )

    def code_step(self, token, code):
        return self.client.post(
            reverse("auth-mfa-verify"), {"mfa_token": token, "code": code}, format="json"
        )

    def test_the_password_alone_gives_no_tokens_and_opens_no_session(self):
        response = self.password_step()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["mfa_required"])
        self.assertNotIn("access", response.data)
        self.assertFalse(Session.objects.exists())

    def test_the_right_code_gives_the_tokens_and_a_session(self):
        token = self.password_step().data["mfa_token"]
        response = self.code_step(token, next_step_code(self.user))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertEqual(Session.objects.filter(user=self.user).count(), 1)

    def test_a_recovery_code_also_signs_in(self):
        token = self.password_step().data["mfa_token"]
        response = self.code_step(token, self.recovery[0])
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_a_wrong_code_is_refused(self):
        token = self.password_step().data["mfa_token"]
        response = self.code_step(token, "000000")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(Session.objects.exists())

    def test_an_invalid_step_token_is_refused(self):
        response = self.code_step("forged", "123456")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_a_missing_field_is_a_bad_request(self):
        response = self.client.post(reverse("auth-mfa-verify"), {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_the_sixth_wrong_code_is_rate_limited(self):
        token = self.password_step().data["mfa_token"]
        for _ in range(5):
            self.code_step(token, "000000")
        response = self.code_step(token, next_step_code(self.user))
        self.assertEqual(response.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_a_user_without_mfa_signs_in_as_before(self):
        other = UserFactory(password=PASSWORD)
        response = self.client.post(
            reverse("auth-login"), {"email": other.email, "password": PASSWORD}, format="json"
        )
        self.assertIn("access", response.data)


class MfaAccountApiTests(FrozenClock, APITestCase):
    def setUp(self):
        super().setUp()
        self.user = UserFactory(password=PASSWORD)
        self.client.force_authenticate(self.user)

    def test_status_before_and_after_activation(self):
        response = self.client.get(reverse("auth-mfa"))
        self.assertEqual(response.data, {"enabled": False, "recovery_codes_left": 0})
        enable(self.user)
        response = self.client.get(reverse("auth-mfa"))
        self.assertEqual(response.data, {"enabled": True, "recovery_codes_left": 8})

    def test_setup_then_confirm(self):
        response = self.client.post(reverse("auth-mfa-setup"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        secret = pyotp.parse_uri(response.data["otpauth_uri"]).secret
        response = self.client.post(
            reverse("auth-mfa-confirm"), {"code": pyotp.TOTP(secret).at(NOW)}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["recovery_codes"]), 8)

    def test_confirm_with_a_wrong_code(self):
        self.client.post(reverse("auth-mfa-setup"))
        response = self.client.post(reverse("auth-mfa-confirm"), {"code": "000000"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_new_recovery_codes(self):
        enable(self.user)
        response = self.client.post(
            reverse("auth-mfa-recovery-codes"), {"code": next_step_code(self.user)}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["recovery_codes"]), 8)

    def test_disable(self):
        enable(self.user)
        response = self.client.post(
            reverse("auth-mfa-disable"),
            {"password": PASSWORD, "code": next_step_code(self.user)},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(mfa.is_enabled(self.user))

    def test_the_secret_never_comes_back_once_active(self):
        enable(self.user)
        response = self.client.get(reverse("auth-mfa"))
        self.assertNotIn(secret_of(self.user), str(response.data))
