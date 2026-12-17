import datetime
from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from apps.clocks.models import Clock
from apps.clocks.selectors import BUSINESS_TZ
from apps.users.tests.factories import UserFactory


class MarkForgottenClocksCommandTests(TestCase):
    def test_marks_and_reports(self):
        clock = Clock.objects.create(
            user=UserFactory(),
            clock_in=datetime.datetime(2026, 12, 15, 8, 2, tzinfo=BUSINESS_TZ),
            work_mode="office",
        )
        out = StringIO()
        call_command("mark_forgotten_clocks", "--at", "2026-12-16T09:00:00+01:00", stdout=out)
        self.assertIn("1 pointage(s) marqué(s) incomplet(s).", out.getvalue())
        clock.refresh_from_db()
        self.assertEqual(clock.status, Clock.Status.INCOMPLETE)

    def test_runs_now_without_a_date(self):
        out = StringIO()
        call_command("mark_forgotten_clocks", stdout=out)
        self.assertIn("0 pointage(s)", out.getvalue())
