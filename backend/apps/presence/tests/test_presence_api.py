# pyright: reportAttributeAccessIssue=false

from datetime import date, datetime, timedelta
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.absences.models import Absence
from apps.clocks.models import Clock
from apps.presence.selectors import local_today, presence_for
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

PARIS = ZoneInfo("Europe/Paris")


def _today():
    return local_today()


def _open_clock(user, work_mode="office"):
    return Clock.objects.create(user=user, clock_in=timezone.now(), work_mode=work_mode)


def _closed_clock(user, hour_in, hour_out):
    day = _today()
    return Clock.objects.create(
        user=user,
        clock_in=datetime(day.year, day.month, day.day, hour_in, 0, tzinfo=PARIS),
        clock_out=datetime(day.year, day.month, day.day, hour_out, 0, tzinfo=PARIS),
        work_mode="office",
    )


def _absence(user, kind, start=None, end=None):
    day = _today()
    return Absence.objects.create(
        user=user,
        created_by=user,
        type=kind,
        start_date=start or day,
        end_date=end or day,
    )


class PresenceTodayTests(APITestCase):
    def setUp(self):
        self.url = reverse("presence-today")

        # The tests read today: they must pass on a weekend too.
        workday = patch("apps.presence.selectors.is_workday", return_value=True)
        workday.start()
        self.addCleanup(workday.stop)

    def _results(self, viewer):
        self.client.force_authenticate(viewer)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return {entry["id"]: entry for entry in response.json()["results"]}

    def test_requires_authentication(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_employee_sees_only_self(self):
        employee = UserFactory()
        UserFactory()
        results = self._results(employee)
        self.assertEqual(list(results), [str(employee.pk)])

    def test_manager_sees_own_team_only(self):
        manager = ManagerFactory()
        member = UserFactory()
        outsider = UserFactory()
        team = Team.objects.create(name="Équipe A", manager=manager)
        TeamMembership.objects.create(team=team, user=member, joined_at=_today())

        results = self._results(manager)

        self.assertIn(str(member.pk), results)
        self.assertIn(str(manager.pk), results)
        self.assertNotIn(str(outsider.pk), results)

    def test_admin_sees_active_accounts_and_not_inactive(self):
        admin = AdminFactory()
        active = UserFactory()
        inactive = UserFactory(is_active=False)

        results = self._results(admin)

        self.assertIn(str(active.pk), results)
        self.assertNotIn(str(inactive.pk), results)

    def test_open_office_clock_gives_office(self):
        user = UserFactory()
        _open_clock(user, work_mode="office")
        self.assertEqual(self._results(user)[str(user.pk)]["status"], "office")

    def test_open_remote_clock_gives_remote_with_work_mode(self):
        user = UserFactory()
        _open_clock(user, work_mode="remote")
        entry = self._results(user)[str(user.pk)]
        self.assertEqual(entry["status"], "remote")
        self.assertEqual(entry["work_mode"], "remote")

    def test_closed_clock_gives_left_with_arrival_and_departure(self):
        user = UserFactory()
        _closed_clock(user, 9, 17)
        entry = self._results(user)[str(user.pk)]
        self.assertEqual(entry["status"], "left")
        self.assertIsNotNone(entry["arrival"])
        self.assertIsNotNone(entry["departure"])

    def test_back_from_a_break_is_at_the_office_again(self):
        user = UserFactory()
        _closed_clock(user, 0, 1)
        _open_clock(user)
        self.assertEqual(self._results(user)[str(user.pk)]["status"], "office")

    def test_open_clock_from_yesterday_is_not_presence(self):
        user = UserFactory()
        Clock.objects.create(
            user=user,
            clock_in=timezone.now() - timedelta(days=1),
            work_mode="office",
        )
        self.assertEqual(self._results(user)[str(user.pk)]["status"], "absent")

    def test_paid_leave_gives_leave(self):
        user = UserFactory()
        _absence(user, Absence.Type.PAID_LEAVE)
        self.assertEqual(self._results(user)[str(user.pk)]["status"], "leave")

    def test_sick_leave_gives_unavailable_without_reason(self):
        user = UserFactory()
        _absence(user, Absence.Type.SICK)
        admin = AdminFactory()

        entry = self._results(admin)[str(user.pk)]

        self.assertEqual(entry["status"], "unavailable")
        self.assertNotIn("type", entry)
        self.assertNotIn("sick", str(entry).lower())

    def test_sick_leave_hides_clock_times(self):
        user = UserFactory()
        _closed_clock(user, 9, 10)
        _absence(user, Absence.Type.SICK)
        entry = self._results(user)[str(user.pk)]
        self.assertEqual(entry["status"], "unavailable")
        self.assertIsNone(entry["arrival"])

    def test_someone_at_work_is_shown_there_even_on_leave(self):
        for kind in (Absence.Type.PAID_LEAVE, Absence.Type.SICK):
            with self.subTest(kind=kind):
                user = UserFactory()
                _open_clock(user, work_mode="remote")
                _absence(user, kind)
                entry = self._results(user)[str(user.pk)]
                self.assertEqual(entry["status"], "remote")
                self.assertIsNotNone(entry["arrival"])

    def test_absence_not_covering_today_is_ignored(self):
        user = UserFactory()
        tomorrow = _today() + timedelta(days=1)
        _absence(user, Absence.Type.PAID_LEAVE, start=tomorrow, end=tomorrow + timedelta(days=2))
        self.assertEqual(self._results(user)[str(user.pk)]["status"], "absent")

    def test_teams_and_managers_are_returned(self):
        manager = ManagerFactory(first_name="Ada", last_name="Lovelace")
        member = UserFactory()
        team = Team.objects.create(name="Équipe B", manager=manager)
        TeamMembership.objects.create(team=team, user=member, joined_at=_today())

        entry = self._results(manager)[str(member.pk)]

        self.assertEqual(entry["teams"], ["Équipe B"])
        self.assertEqual(entry["managers"], ["Ada Lovelace"])

    def test_departed_member_is_not_listed_under_team(self):
        manager = ManagerFactory()
        member = UserFactory()
        team = Team.objects.create(name="Équipe C", manager=manager)
        TeamMembership.objects.create(
            team=team,
            user=member,
            joined_at=_today() - timedelta(days=30),
            left_at=_today() - timedelta(days=1),
        )
        entry = self._results(member)[str(member.pk)]
        self.assertEqual(entry["teams"], [])


class ParisDayTests(APITestCase):
    """The day starts at midnight in Paris, not at midnight UTC (01:00 in winter)."""

    def setUp(self):
        workday = patch("apps.presence.selectors.is_workday", return_value=True)
        workday.start()
        self.addCleanup(workday.stop)

    def _entry(self, user, now):
        self.client.force_authenticate(user)
        with patch("django.utils.timezone.now", return_value=now):
            response = self.client.get(reverse("presence-today"))
        return response.json()

    def test_a_clock_in_at_half_past_midnight_counts_for_the_day(self):
        user = UserFactory()
        Clock.objects.create(
            user=user,
            clock_in=datetime(2027, 1, 5, 0, 30, tzinfo=PARIS),
            work_mode="office",
        )
        body = self._entry(user, datetime(2027, 1, 5, 8, 0, tzinfo=PARIS))
        self.assertEqual(body["results"][0]["status"], "office")

    def test_the_day_is_the_paris_day_before_one_in_the_morning(self):
        user = UserFactory()
        body = self._entry(user, datetime(2027, 1, 5, 0, 30, tzinfo=PARIS))
        self.assertEqual(body["date"], "2027-01-05")


class DayOffTests(APITestCase):
    HOLIDAY = date(2027, 1, 1)
    SATURDAY = date(2027, 1, 9)
    MONDAY = date(2027, 1, 11)

    def _status(self, user, day):
        return presence_for(user, day)[0]["status"]

    def _slot(self, user, day, kind=Schedule.Type.WORK):
        Schedule.objects.create(
            user=user,
            created_by=user,
            date=day,
            planned_start="09:00",
            planned_end="17:00",
            type=kind,
        )

    def test_nobody_is_absent_on_a_weekend_or_a_public_holiday(self):
        user = UserFactory()
        self.assertEqual(self._status(user, self.HOLIDAY), "off")
        self.assertEqual(self._status(user, self.SATURDAY), "off")
        self.assertEqual(self._status(user, self.MONDAY), "absent")

    def test_a_slot_planned_on_a_public_holiday_does_not_make_an_absence(self):
        user = UserFactory()
        self._slot(user, self.HOLIDAY)
        self.assertEqual(self._status(user, self.HOLIDAY), "off")

    def test_someone_planned_on_a_saturday_is_expected(self):
        user = UserFactory()
        self._slot(user, self.SATURDAY)
        self.assertEqual(self._status(user, self.SATURDAY), "absent")

    def test_a_slot_that_is_not_work_does_not_count(self):
        user = UserFactory()
        self._slot(user, self.SATURDAY, Schedule.Type.LEAVE)
        self.assertEqual(self._status(user, self.SATURDAY), "off")

    def test_an_absence_comes_before_the_day_off(self):
        user = UserFactory()
        _absence(user, Absence.Type.SICK, start=self.HOLIDAY, end=self.HOLIDAY)
        self.assertEqual(self._status(user, self.HOLIDAY), "unavailable")
