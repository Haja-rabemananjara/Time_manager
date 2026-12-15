import datetime
from io import StringIO

from django.core import mail
from django.core.management import call_command
from django.test import TestCase

from apps.notifications.models import Notification
from apps.schedules.models import Schedule
from apps.users.models import UserPreferences
from apps.users.tests.factories import UserFactory

AT = "2026-12-16T08:50:00+01:00"


class SendRemindersCommandTests(TestCase):
    def setUp(self):
        self.user = UserFactory()
        Schedule.objects.create(
            user=self.user,
            created_by=self.user,
            date=datetime.date(2026, 12, 16),
            planned_start=datetime.time(9),
            planned_end=datetime.time(17),
        )

    def run_command(self, at=AT):
        out = StringIO()
        with self.captureOnCommitCallbacks(execute=True):
            call_command("send_reminders", "--at", at, stdout=out)
        return out.getvalue()

    def test_sends_the_due_reminder_in_the_app_and_by_push(self):
        output = self.run_command()
        notification = Notification.objects.get(user=self.user)
        self.assertEqual(notification.type, "clock_in_reminder")
        self.assertEqual(notification.body, "Votre journée commence à 09:00.")
        self.assertEqual(notification.channels, ["in_app", "push"])
        self.assertIn("1 rappel(s) dû(s), 1 envoyé(s).", output)

    def test_running_again_sends_nothing_new(self):
        self.run_command()
        output = self.run_command()
        self.assertEqual(Notification.objects.count(), 1)
        self.assertIn("1 rappel(s) dû(s), 0 envoyé(s).", output)

    def test_reminders_are_not_e_mailed(self):
        UserPreferences.objects.create(user=self.user, channel_email=True)
        self.run_command()
        self.assertEqual(mail.outbox, [])

    def test_nothing_due(self):
        output = self.run_command("2026-12-16T07:00:00+01:00")
        self.assertIn("0 rappel(s) dû(s), 0 envoyé(s).", output)
        self.assertFalse(Notification.objects.exists())

    def test_runs_at_the_current_time_by_default(self):
        out = StringIO()
        call_command("send_reminders", stdout=out)
        self.assertIn("rappel(s)", out.getvalue())
