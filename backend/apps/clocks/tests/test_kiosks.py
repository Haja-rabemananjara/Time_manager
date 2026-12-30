from datetime import UTC, datetime, timedelta
from io import StringIO
from unittest import mock

import pyotp
from django.core.management import call_command
from django.test import TestCase
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.test import APIRequestFactory

from apps.audit.models import AuditLog
from apps.clocks import kiosks
from apps.clocks.authentication import IsKiosk, KioskKeyAuthentication
from apps.clocks.models import Kiosk
from core import crypto

NOW = datetime(2026, 12, 30, 9, 0, 12, tzinfo=UTC)


class FrozenClock:
    def setUp(self):
        patcher = mock.patch("django.utils.timezone.now", return_value=NOW)
        patcher.start()
        self.addCleanup(patcher.stop)
        super().setUp()


def code_at(kiosk: Kiosk, moment: datetime) -> str:
    return pyotp.TOTP(crypto.decrypt(kiosk.totp_secret)).at(moment)


class CreateKioskTests(TestCase):
    def test_the_key_is_returned_but_only_its_hash_is_stored(self):
        kiosk, raw_key = kiosks.create_kiosk(name="Accueil", location="Hall")
        self.assertNotEqual(kiosk.device_key_hash, raw_key)
        self.assertEqual(kiosk.device_key_hash, kiosks.hash_device_key(raw_key))

    def test_the_seed_is_stored_encrypted(self):
        kiosk, _ = kiosks.create_kiosk(name="Accueil", location="Hall")
        seed = crypto.decrypt(kiosk.totp_secret)
        self.assertEqual(len(seed), 32)
        self.assertNotIn(seed, kiosk.totp_secret)

    def test_two_kiosks_get_different_keys(self):
        _, first = kiosks.create_kiosk(name="A", location="")
        _, second = kiosks.create_kiosk(name="B", location="")
        self.assertNotEqual(first, second)

    def test_the_creation_is_audited(self):
        kiosk, _ = kiosks.create_kiosk(name="Accueil", location="Hall")
        log = AuditLog.objects.get(action=AuditLog.Action.KIOSK_CHANGED)
        self.assertEqual(log.entity_id, kiosk.id)
        self.assertEqual(log.details, {"change": "created"})


class DeviceKeyTests(TestCase):
    def setUp(self):
        self.kiosk, self.raw_key = kiosks.create_kiosk(name="Accueil", location="Hall")

    def test_the_right_key_finds_the_kiosk(self):
        self.assertEqual(kiosks.kiosk_for_device_key(self.raw_key), self.kiosk)

    def test_a_wrong_key_finds_nothing(self):
        self.assertIsNone(kiosks.kiosk_for_device_key("wrong"))

    def test_an_inactive_kiosk_is_not_found(self):
        Kiosk.objects.filter(pk=self.kiosk.pk).update(is_active=False)
        self.assertIsNone(kiosks.kiosk_for_device_key(self.raw_key))


class CurrentCodeTests(FrozenClock, TestCase):
    def test_returns_the_code_of_the_current_step(self):
        kiosk, _ = kiosks.create_kiosk(name="Accueil", location="Hall")
        code, _ = kiosks.current_code(kiosk)
        self.assertEqual(code, code_at(kiosk, NOW))

    def test_returns_the_seconds_left_in_the_step(self):
        kiosk, _ = kiosks.create_kiosk(name="Accueil", location="Hall")
        _, seconds = kiosks.current_code(kiosk)
        self.assertEqual(seconds, 18)


class VerifyKioskCodeTests(FrozenClock, TestCase):
    def setUp(self):
        super().setUp()
        self.kiosk, _ = kiosks.create_kiosk(name="Accueil", location="Hall")

    def test_the_current_code_is_accepted(self):
        self.assertEqual(kiosks.verify_kiosk_code(code_at(self.kiosk, NOW)), self.kiosk)

    def test_the_previous_code_is_still_accepted(self):
        previous = code_at(self.kiosk, NOW - timedelta(seconds=30))
        self.assertEqual(kiosks.verify_kiosk_code(previous), self.kiosk)

    def test_a_code_two_steps_old_is_refused(self):
        old = code_at(self.kiosk, NOW - timedelta(seconds=60))
        with self.assertRaises(kiosks.InvalidKioskCode):
            kiosks.verify_kiosk_code(old)

    def test_a_code_from_the_next_step_is_refused(self):
        future = code_at(self.kiosk, NOW + timedelta(seconds=30))
        with self.assertRaises(kiosks.InvalidKioskCode):
            kiosks.verify_kiosk_code(future)

    def test_spaces_are_ignored(self):
        code = code_at(self.kiosk, NOW)
        self.assertEqual(kiosks.verify_kiosk_code(f"{code[:3]} {code[3:]}"), self.kiosk)

    def test_a_code_that_is_not_six_digits_is_refused(self):
        for code in ["", "12345", "1234567", "abcdef"]:
            with self.subTest(code=code), self.assertRaises(kiosks.InvalidKioskCode):
                kiosks.verify_kiosk_code(code)

    def test_an_inactive_kiosk_code_is_refused(self):
        Kiosk.objects.filter(pk=self.kiosk.pk).update(is_active=False)
        with self.assertRaises(kiosks.InvalidKioskCode):
            kiosks.verify_kiosk_code(code_at(self.kiosk, NOW))

    def test_the_kiosk_showing_the_code_is_returned(self):
        other, _ = kiosks.create_kiosk(name="Parking", location="Sous-sol")
        self.assertEqual(kiosks.verify_kiosk_code(code_at(other, NOW)), other)


class KioskKeyAuthenticationTests(TestCase):
    def setUp(self):
        self.kiosk, self.raw_key = kiosks.create_kiosk(name="Accueil", location="Hall")
        self.factory = APIRequestFactory()
        self.auth = KioskKeyAuthentication()

    def test_without_the_header_nothing_is_authenticated(self):
        self.assertIsNone(self.auth.authenticate(self.factory.get("/")))

    def test_the_right_key_gives_the_kiosk_and_no_user(self):
        request = self.factory.get("/", HTTP_X_KIOSK_KEY=self.raw_key)
        user, kiosk = self.auth.authenticate(request)
        self.assertFalse(user.is_authenticated)
        self.assertEqual(kiosk, self.kiosk)

    def test_a_wrong_key_is_rejected(self):
        request = self.factory.get("/", HTTP_X_KIOSK_KEY="wrong")
        with self.assertRaises(AuthenticationFailed):
            self.auth.authenticate(request)

    def test_the_challenge_header_names_the_scheme(self):
        self.assertEqual(self.auth.authenticate_header(self.factory.get("/")), "Kiosk")


class IsKioskTests(TestCase):
    def test_allows_a_kiosk(self):
        kiosk, _ = kiosks.create_kiosk(name="Accueil", location="Hall")
        request = mock.Mock(auth=kiosk)
        self.assertTrue(IsKiosk().has_permission(request, None))

    def test_refuses_anything_else(self):
        request = mock.Mock(auth=None)
        self.assertFalse(IsKiosk().has_permission(request, None))


class CreateKioskCommandTests(TestCase):
    def test_creates_the_kiosk_and_prints_its_key_once(self):
        out = StringIO()
        call_command("create_kiosk", "Accueil", "--location", "Hall", stdout=out)
        kiosk = Kiosk.objects.get(name="Accueil")
        self.assertEqual(kiosk.location, "Hall")
        raw_key = out.getvalue().split(": ")[-1].strip()
        self.assertEqual(kiosks.kiosk_for_device_key(raw_key), kiosk)

    def test_the_location_is_optional(self):
        call_command("create_kiosk", "Parking", stdout=StringIO())
        self.assertEqual(Kiosk.objects.get(name="Parking").location, "")
