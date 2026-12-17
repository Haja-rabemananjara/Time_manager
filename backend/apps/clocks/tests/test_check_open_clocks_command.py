import datetime
from io import StringIO

from django.core.management import CommandError, call_command
from django.test import TestCase

from apps.clocks.models import Clock
from apps.users.tests.factories import UserFactory

START = datetime.datetime(2026, 12, 16, 8, 0, tzinfo=datetime.UTC)


def _clock(user, hour, **fields):
    return Clock.objects.create(
        user=user,
        clock_in=START.replace(hour=hour),
        work_mode="office",
        **fields,
    )


class CheckOpenClocksCommandTests(TestCase):
    def test_no_duplicate(self):
        _clock(UserFactory(), 8)
        _clock(UserFactory(), 9)
        out = StringIO()
        call_command("check_open_clocks", "--since", START.isoformat(), stdout=out)
        self.assertIn("0 utilisateur(s) avec deux pointages en cours.", out.getvalue())
        self.assertIn("2 pointage(s) depuis", out.getvalue())
        self.assertIn("Aucun doublon.", out.getvalue())

    def test_forgotten_clock_is_not_a_duplicate(self):
        user = UserFactory()
        _clock(user, 8, status=Clock.Status.INCOMPLETE)
        _clock(user, 9)
        out = StringIO()
        call_command("check_open_clocks", stdout=out)
        self.assertIn("Aucun doublon.", out.getvalue())

    def test_two_clock_ins_since_the_start_fail(self):
        user = UserFactory()
        _clock(user, 8, clock_out=START.replace(hour=8, minute=1))
        _clock(user, 9)
        out = StringIO()
        with self.assertRaisesMessage(CommandError, "Doublon de pointage détecté."):
            call_command("check_open_clocks", "--since", START.isoformat(), stdout=out)
        self.assertIn("1 utilisateur(s) en double.", out.getvalue())

    def test_clocks_before_the_start_are_ignored(self):
        user = UserFactory()
        _clock(user, 7, clock_out=START.replace(hour=7, minute=30))
        _clock(user, 9)
        out = StringIO()
        call_command("check_open_clocks", "--since", START.isoformat(), stdout=out)
        self.assertIn("Aucun doublon.", out.getvalue())
