import datetime
from io import StringIO

from django.core import mail
from django.core.management import call_command
from django.test import TestCase

from apps.clocks.models import Clock
from apps.notifications.models import Notification
from apps.notifications.reminders import BUSINESS_TZ
from apps.teams.models import Team, TeamMembership
from apps.users.models import UserPreferences, WorkContract
from apps.users.tests.factories import ManagerFactory, UserFactory

AT = "2026-12-16T18:00:00+01:00"


class SendAlertsCommandTests(TestCase):
    def setUp(self):
        self.user = UserFactory()
        # A team and a contract: otherwise the setup alert would be sent too.
        joined = datetime.date(2026, 11, 16)
        team = Team.objects.create(name="Support", manager=ManagerFactory())
        TeamMembership.objects.create(team=team, user=self.user, joined_at=joined)
        WorkContract.objects.create(user=self.user, start_date=joined, weekly_hours=35)
        Clock.objects.create(
            user=self.user,
            clock_in=datetime.datetime(2026, 12, 16, 8, 2, tzinfo=BUSINESS_TZ),
            work_mode="office",
        )

    def run_command(self, at=AT):
        out = StringIO()
        with self.captureOnCommitCallbacks(execute=True):
            call_command("send_alerts", "--at", at, stdout=out)
        return out.getvalue()

    def test_sends_the_long_day_alert_in_the_app_and_by_push(self):
        output = self.run_command()
        notification = Notification.objects.get(user=self.user)
        self.assertEqual(notification.type, "long_shift_warning")
        self.assertEqual(notification.title, "Votre journée est déjà longue")
        self.assertIn("depuis 08:02, soit 9 h 58", notification.body)
        self.assertEqual(notification.channels, ["in_app", "push"])
        self.assertIn("1 alerte(s) due(s), 1 envoyée(s).", output)

    def test_running_again_sends_nothing_new(self):
        self.run_command()
        output = self.run_command("2026-12-16T18:05:00+01:00")
        self.assertEqual(Notification.objects.count(), 1)
        self.assertIn("1 alerte(s) due(s), 0 envoyée(s).", output)

    def test_alerts_are_not_e_mailed(self):
        UserPreferences.objects.create(user=self.user, channel_email=True)
        self.run_command()
        self.assertEqual(mail.outbox, [])

    def test_runs_now_without_a_date(self):
        output = StringIO()
        call_command("send_alerts", stdout=output)
        self.assertIn("alerte(s) due(s)", output.getvalue())

    def test_a_forgotten_clock_out_points_to_the_manager(self):
        self.run_command("2026-12-17T09:00:00+01:00")
        notification = Notification.objects.get(user=self.user)
        self.assertEqual(notification.type, "incomplete_clock")
        self.assertEqual(
            notification.body,
            "Votre pointage du 16/12/2026, commencé à 08:02, est resté ouvert. "
            "Déclarez votre heure de départ dans « Mes pointages ».",
        )
