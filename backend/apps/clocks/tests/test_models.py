# pyright: reportAttributeAccessIssue=false

from datetime import datetime
from zoneinfo import ZoneInfo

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
