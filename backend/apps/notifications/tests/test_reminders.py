import datetime

from django.test import TestCase

from apps.absences.models import Absence
from apps.clocks.models import Clock
from apps.notifications.reminders import BUSINESS_TZ, due_reminders
from apps.schedules.models import Schedule
from apps.system.models import SystemSettings
from apps.users.models import UserPreferences
from apps.users.tests.factories import UserFactory

DAY = datetime.date(2026, 12, 16)


def at(hour, minute=0, day=DAY):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=BUSINESS_TZ)


class DueRemindersTests(TestCase):
    def setUp(self):
        SystemSettings.load()  # 30 and 15 min before the start, 15 before the end
        self.user = UserFactory()

    def plan(self, start=9, end=17, user=None, **extra):
        user = user or self.user
        return Schedule.objects.create(
            user=user,
            created_by=user,
            date=DAY,
            planned_start=datetime.time(start),
            planned_end=datetime.time(end),
            **extra,
        )

    def clock(self, clock_in, clock_out=None, **extra):
        return Clock.objects.create(
            user=self.user, clock_in=clock_in, clock_out=clock_out, work_mode="office", **extra
        )

    def keys(self, now):
        return [reminder.dedup_key for reminder in due_reminders(now)]

    def test_nothing_planned_means_no_reminder(self):
        self.assertEqual(due_reminders(at(8, 45)), [])

    def test_first_clock_in_reminder_from_30_minutes_before(self):
        self.plan()
        self.assertEqual(self.keys(at(8, 29)), [])
        [reminder] = due_reminders(at(8, 35))
        self.assertEqual(reminder.user_id, self.user.id)
        self.assertEqual(reminder.type, "clock_in_reminder")
        self.assertEqual(reminder.payload, {"start": "09:00"})
        self.assertEqual(reminder.dedup_key, f"clock_in_reminder:{self.user.id}:{DAY}:first")

    def test_a_late_run_sends_only_the_second_reminder(self):
        self.plan()
        self.assertEqual(self.keys(at(8, 50)), [f"clock_in_reminder:{self.user.id}:{DAY}:second"])

    def test_no_clock_in_reminder_once_the_day_has_started(self):
        self.plan()
        self.assertEqual(self.keys(at(9, 0)), [])

    def test_no_clock_in_reminder_after_clocking_in(self):
        self.plan()
        self.clock(at(8, 30))
        self.assertEqual(self.keys(at(8, 50)), [])

    def test_a_superseded_clock_does_not_count_as_clocking_in(self):
        self.plan()
        self.clock(at(8, 30), at(8, 31), status=Clock.Status.SUPERSEDED)
        self.assertEqual(len(self.keys(at(8, 50))), 1)

    def test_the_earliest_start_and_latest_end_of_the_day_count(self):
        self.plan(13, 17)
        self.plan(9, 12)
        self.assertEqual(due_reminders(at(8, 45))[0].payload, {"start": "09:00"})
        self.clock(at(8, 55))
        self.assertEqual(due_reminders(at(16, 50))[0].payload, {"end": "17:00"})

    def test_clock_out_reminder_while_the_clock_is_open(self):
        self.plan()
        self.clock(at(8, 55))
        self.assertEqual(self.keys(at(16, 40)), [])
        self.assertEqual(self.keys(at(16, 50)), [f"clock_out_reminder:{self.user.id}:{DAY}"])
        self.assertEqual(self.keys(at(17, 0)), [])

    def test_no_clock_out_reminder_once_clocked_out(self):
        self.plan()
        self.clock(at(8, 55), at(16, 30))
        self.assertEqual(self.keys(at(16, 50)), [])

    def test_personal_delays_replace_the_company_ones(self):
        self.plan()
        UserPreferences.objects.create(
            user=self.user,
            first_clock_in_reminder_min=60,
            second_clock_in_reminder_min=5,
            clock_out_reminder_min=30,
        )
        self.assertEqual(self.keys(at(8, 5)), [f"clock_in_reminder:{self.user.id}:{DAY}:first"])
        self.assertEqual(self.keys(at(8, 50)), [f"clock_in_reminder:{self.user.id}:{DAY}:first"])
        self.assertEqual(self.keys(at(8, 56)), [f"clock_in_reminder:{self.user.id}:{DAY}:second"])
        self.clock(at(8, 58))
        self.assertEqual(len(self.keys(at(16, 35))), 1)

    def test_company_defaults_fill_a_missing_personal_delay(self):
        self.plan()
        UserPreferences.objects.create(user=self.user, first_clock_in_reminder_min=None)
        self.assertEqual(len(self.keys(at(8, 35))), 1)

    def test_nobody_who_turned_reminders_off(self):
        self.plan()
        UserPreferences.objects.create(user=self.user, reminders_enabled=False)
        self.assertEqual(self.keys(at(8, 50)), [])

    def test_nobody_absent_that_day(self):
        self.plan()
        Absence.objects.create(
            user=self.user,
            created_by=self.user,
            type=Absence.Type.PAID_LEAVE,
            start_date=DAY,
            end_date=DAY,
        )
        self.assertEqual(self.keys(at(8, 50)), [])

    def test_only_working_days_of_active_people(self):
        self.plan(type=Schedule.Type.LEAVE)
        self.plan(
            user=UserFactory(),
            work_mode="remote",
            remote_status=Schedule.RemoteStatus.REJECTED,
        )
        self.plan(user=UserFactory(is_active=False))
        trainee = UserFactory()
        self.plan(user=trainee, type=Schedule.Type.TRAINING)
        self.assertEqual(self.keys(at(8, 50)), [f"clock_in_reminder:{trainee.id}:{DAY}:second"])
