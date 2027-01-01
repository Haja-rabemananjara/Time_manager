# pyright: reportAttributeAccessIssue=false

from datetime import datetime
from zoneinfo import ZoneInfo

from django.db import IntegrityError, transaction
from django.test import TestCase

from apps.clocks.models import Clock, Kiosk
from apps.users.tests.factories import UserFactory

PARIS = ZoneInfo("Europe/Paris")


class ClockModelStrTests(TestCase):
    def test_clock_str_contains_user_and_time(self):
        user = UserFactory()
        clock = Clock.objects.create(
            user=user,
            clock_in=datetime(2026, 10, 12, 9, 0, tzinfo=PARIS),
            work_mode="office",
        )
        result = str(clock)
        self.assertIn(str(user), result)

    def test_kiosk_str_contains_name_and_location(self):
        kiosk = Kiosk.objects.create(
            name="Accueil",
            location="Hall principal",
            totp_secret="secret",
            device_key_hash="hash",
        )
        self.assertEqual(str(kiosk), "Accueil (Hall principal)")


class ClockOutSourceConstraintTests(TestCase):
    def setUp(self):
        self.user = UserFactory()
        self.kiosk = Kiosk.objects.create(
            name="Accueil", location="Hall", totp_secret="s", device_key_hash="h"
        )

    def _clock(self, **fields):
        return Clock.objects.create(
            user=self.user,
            clock_in=datetime(2026, 10, 12, 9, 0, tzinfo=PARIS),
            clock_out=datetime(2026, 10, 12, 18, 0, tzinfo=PARIS),
            work_mode="office",
            **fields,
        )

    def test_a_qr_clock_out_needs_a_kiosk(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            self._clock(clock_out_source="qr")

    def test_a_qr_clock_out_with_a_kiosk_is_saved(self):
        clock = self._clock(clock_out_source="qr", clock_out_kiosk=self.kiosk)
        self.assertEqual(clock.clock_out_kiosk, self.kiosk)

    def test_clock_out_source_is_empty_by_default(self):
        self.assertIsNone(self._clock().clock_out_source)
