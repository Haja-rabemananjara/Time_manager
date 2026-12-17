import datetime

from django.test import TestCase

from apps.clocks.models import Clock
from apps.notifications.alerts import due_alerts
from apps.notifications.reminders import BUSINESS_TZ
from apps.system.models import SystemSettings
from apps.teams.models import Team, TeamMembership
from apps.users.models import UserPreferences
from apps.users.tests.factories import ManagerFactory, UserFactory

DAY = datetime.date(2026, 12, 16)


def at(hour, minute=0, day=DAY):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=BUSINESS_TZ)


class DueAlertsTests(TestCase):
    def setUp(self):
        SystemSettings.load()  # 9 h 30 for a long day, 14 h for a forgotten clock
        self.user = UserFactory()

    def clock(self, clock_in, clock_out=None, user=None, **extra):
        return Clock.objects.create(
            user=user or self.user,
            clock_in=clock_in,
            clock_out=clock_out,
            work_mode="office",
            **extra,
        )

    def test_nothing_open_means_no_alert(self):
        self.clock(at(8), at(17))
        self.assertEqual(due_alerts(at(20)), [])

    def test_a_long_day_from_9_h_30(self):
        clock = self.clock(at(8, 2))
        self.assertEqual(due_alerts(at(17, 31)), [])
        [alert] = due_alerts(at(17, 40))
        self.assertEqual(alert.user_id, self.user.id)
        self.assertEqual(alert.type, "long_shift_warning")
        self.assertEqual(alert.payload, {"start": "08:02", "duration": "9 h 38"})
        self.assertEqual(alert.dedup_key, f"long_shift_warning:{clock.id}")

    def test_the_company_threshold_applies(self):
        SystemSettings.objects.update(long_shift_warning_min=480)
        self.clock(at(8))
        self.assertEqual([a.type for a in due_alerts(at(16, 5))], ["long_shift_warning"])

    def test_a_clock_left_open_since_yesterday(self):
        yesterday = DAY - datetime.timedelta(days=1)
        clock = self.clock(at(8, 2, yesterday))
        [alert] = due_alerts(at(9))
        self.assertEqual(alert.type, "incomplete_clock")
        self.assertEqual(alert.payload, {"date": "15/12/2026", "start": "08:02"})
        self.assertEqual(alert.dedup_key, f"incomplete_clock:{clock.id}")

    def test_a_night_shift_is_not_forgotten_at_midnight(self):
        yesterday = DAY - datetime.timedelta(days=1)
        self.clock(at(22, 0, yesterday))
        self.assertEqual(due_alerts(at(1)), [])
        self.assertEqual([a.type for a in due_alerts(at(8))], ["long_shift_warning"])
        self.assertEqual([a.type for a in due_alerts(at(12))], ["incomplete_clock"])

    def test_old_clocks_are_left_alone(self):
        self.clock(at(8, day=DAY - datetime.timedelta(days=8)))
        self.assertEqual(due_alerts(at(9)), [])

    def test_closed_superseded_and_inactive_are_ignored(self):
        self.clock(at(8), status=Clock.Status.SUPERSEDED)
        self.clock(at(8), user=UserFactory(is_active=False))
        self.assertEqual(due_alerts(at(19)), [])

    def test_a_future_clock_is_ignored(self):
        self.clock(at(20))
        self.assertEqual(due_alerts(at(19)), [])

    def test_sent_even_with_reminders_off(self):
        UserPreferences.objects.update_or_create(
            user=self.user, defaults={"reminders_enabled": False}
        )
        self.clock(at(8))
        self.assertEqual(len(due_alerts(at(18))), 1)

    def join(self, manager, left_at=None):
        team = Team.objects.create(name=f"Équipe {manager.pk}", manager=manager)
        TeamMembership.objects.create(
            team=team, user=self.user, joined_at=DAY - datetime.timedelta(days=30), left_at=left_at
        )
        return team

    def test_the_managers_are_told_about_a_forgotten_clock_out(self):
        self.user.first_name, self.user.last_name = "Ana", "Lopez"
        self.user.save()
        manager = ManagerFactory()
        self.join(manager)
        clock = self.clock(at(8, 2, DAY - datetime.timedelta(days=1)))

        alerts = {a.type: a for a in due_alerts(at(9))}
        told = alerts["clock_needs_review"]
        self.assertEqual(told.user_id, manager.id)
        self.assertEqual(
            told.payload, {"employee_name": "Ana Lopez", "date": "15/12/2026", "start": "08:02"}
        )
        self.assertEqual(told.dedup_key, f"clock_needs_review:{clock.id}:{manager.id}")

    def test_a_long_day_stays_between_the_person_and_the_app(self):
        self.join(ManagerFactory())
        self.clock(at(8))
        self.assertEqual([a.type for a in due_alerts(at(18))], ["long_shift_warning"])

    def test_former_and_inactive_managers_are_not_told(self):
        self.join(ManagerFactory(), left_at=DAY - datetime.timedelta(days=2))
        self.join(ManagerFactory(is_active=False))
        self.clock(at(8, 2, DAY - datetime.timedelta(days=1)))
        self.assertEqual([a.type for a in due_alerts(at(9))], ["incomplete_clock"])

    def test_a_clock_already_marked_incomplete_still_raises_the_alert(self):
        clock = self.clock(at(8, 2, DAY - datetime.timedelta(days=1)), status="incomplete")
        [alert] = due_alerts(at(9))
        self.assertEqual(alert.dedup_key, f"incomplete_clock:{clock.id}")
