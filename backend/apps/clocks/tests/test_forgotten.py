import datetime

from django.test import TestCase

from apps.audit.models import AuditLog
from apps.clocks.models import Clock
from apps.clocks.selectors import BUSINESS_TZ, get_review_clocks, left_open
from apps.clocks.services import clock_in, mark_forgotten_clocks
from apps.system.models import SystemSettings
from apps.users.tests.factories import UserFactory

DAY = datetime.date(2026, 12, 16)
YESTERDAY = DAY - datetime.timedelta(days=1)


def at(hour, minute=0, day=DAY):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=BUSINESS_TZ)


class LeftOpenTests(TestCase):
    def test_a_clock_of_today_is_never_left_open(self):
        self.assertFalse(left_open(at(0, 30), at(23), 14))

    def test_a_clock_of_yesterday_once_past_the_limit(self):
        self.assertFalse(left_open(at(22, day=YESTERDAY), at(8), 14))
        self.assertTrue(left_open(at(22, day=YESTERDAY), at(12), 14))


class MarkForgottenClocksTests(TestCase):
    def setUp(self):
        SystemSettings.load()  # 14 h
        self.user = UserFactory()

    def clock(self, clock_in, clock_out=None, user=None):
        return Clock.objects.create(
            user=user or self.user, clock_in=clock_in, clock_out=clock_out, work_mode="office"
        )

    def test_a_clock_left_open_since_yesterday_is_marked_incomplete(self):
        clock = self.clock(at(8, 2, YESTERDAY))
        self.assertEqual(mark_forgotten_clocks(at(9)), [clock])
        clock.refresh_from_db()
        self.assertEqual(clock.status, Clock.Status.INCOMPLETE)
        self.assertTrue(clock.needs_review)
        self.assertIsNone(clock.clock_out)
        self.assertEqual(list(get_review_clocks(self.user)), [clock])

    def test_the_system_signs_the_audit_line(self):
        clock = self.clock(at(8, 2, YESTERDAY))
        mark_forgotten_clocks(at(9))
        line = AuditLog.objects.get(action=AuditLog.Action.CLOCK_MARKED_INCOMPLETE)
        self.assertIsNone(line.actor)
        self.assertEqual(line.entity_type, "Clock")
        self.assertEqual(line.entity_id, clock.id)
        self.assertEqual(line.details, {"user": str(self.user.id)})

    def test_the_person_can_clock_in_again(self):
        self.clock(at(8, 2, YESTERDAY))
        mark_forgotten_clocks(at(9))
        _, created = clock_in(self.user, "office")
        self.assertTrue(created)

    def test_running_days_and_closed_clocks_are_left_alone(self):
        self.clock(at(8))
        self.clock(at(8, day=YESTERDAY), at(17, day=YESTERDAY), user=UserFactory())
        self.clock(at(22, day=YESTERDAY), user=UserFactory())
        self.assertEqual(mark_forgotten_clocks(at(9)), [])
        self.assertFalse(Clock.objects.exclude(status=Clock.Status.ACTIVE).exists())

    def test_running_again_marks_nothing_new(self):
        self.clock(at(8, 2, YESTERDAY))
        mark_forgotten_clocks(at(9))
        self.assertEqual(mark_forgotten_clocks(at(9, 5)), [])
        self.assertEqual(AuditLog.objects.count(), 1)
