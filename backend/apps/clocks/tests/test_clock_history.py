# pyright: reportAttributeAccessIssue=false

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.clocks.models import Clock
from apps.users.tests.factories import UserFactory

PARIS = ZoneInfo("Europe/Paris")


def _clock(user, y, mo, d, h1, m1, h2=None, m2=None, **kwargs):
    """Create a clock with Paris-local wall-clock times.

    clock_in at (h1:m1); clock_out at (h2:m2) if given, else left open.
    Times are built in Europe/Paris then stored (Django converts to UTC).
    """
    clock_in = datetime(y, mo, d, h1, m1, tzinfo=PARIS)
    clock_out = datetime(y, mo, d, h2, m2, tzinfo=PARIS) if h2 is not None else None  # pyright: ignore[reportArgumentType]
    return Clock.objects.create(
        user=user,
        clock_in=clock_in,
        clock_out=clock_out,
        work_mode="office",
        **kwargs,
    )


class ClockSummaryTests(APITestCase):
    def setUp(self):
        self.url = reverse("clock-me-summary")
        self.user = UserFactory()
        self.client.force_authenticate(self.user)

    def test_summary_sums_hours_on_known_data(self):
        _clock(self.user, 2026, 10, 12, 9, 0, 17, 0)
        _clock(self.user, 2026, 10, 12, 18, 0, 22, 0)

        response = self.client.get(
            self.url,
            {"date_from": "2026-10-12T00:00:00+02:00", "date_to": "2026-10-13T00:00:00+02:00"},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["total_hours"], 12.0)
        self.assertEqual(len(response.data["days"]), 1)
        self.assertEqual(response.data["days"][0]["hours"], 12.0)

    def test_summary_groups_by_local_day(self):
        _clock(self.user, 2026, 10, 12, 0, 30, 1, 30)

        response = self.client.get(
            self.url,
            {"date_from": "2026-10-12T00:00:00+02:00", "date_to": "2026-10-13T00:00:00+02:00"},
        )
        self.assertEqual(response.data["total_hours"], 1.0)
        self.assertEqual(str(response.data["days"][0]["date"]), "2026-10-12")

    def test_summary_ignores_open_clock(self):
        _clock(self.user, 2026, 10, 12, 9, 0)
        response = self.client.get(
            self.url,
            {"date_from": "2026-10-12T00:00:00+02:00", "date_to": "2026-10-13T00:00:00+02:00"},
        )
        self.assertEqual(response.data["total_hours"], 0.0)
        self.assertEqual(response.data["days"], [])

    def test_summary_ignores_incomplete_clock(self):
        _clock(
            self.user,
            2026,
            10,
            12,
            9,
            0,
            17,
            0,
            status=Clock.Status.INCOMPLETE,
        )
        response = self.client.get(
            self.url,
            {"date_from": "2026-10-12T00:00:00+02:00", "date_to": "2026-10-13T00:00:00+02:00"},
        )
        self.assertEqual(response.data["total_hours"], 0.0)

    def test_summary_unauthenticated_returns_401(self):
        self.client.force_authenticate(None)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_summary_rejects_inverted_range(self):
        response = self.client.get(
            self.url,
            {"date_from": "2026-10-13T00:00:00+02:00", "date_to": "2026-10-12T00:00:00+02:00"},
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_summary_splits_hours_across_midnight(self):
        Clock.objects.create(
            user=self.user,
            clock_in=datetime(2026, 10, 12, 22, 0, tzinfo=PARIS),
            clock_out=datetime(2026, 10, 13, 2, 0, tzinfo=PARIS),
            work_mode="office",
        )
        response = self.client.get(
            self.url,
            {"date_from": "2026-10-12T00:00:00+02:00", "date_to": "2026-10-14T00:00:00+02:00"},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["total_hours"], 4.0)
        by_day = {str(d["date"]): d["hours"] for d in response.data["days"]}
        self.assertEqual(by_day["2026-10-12"], 2.0)
        self.assertEqual(by_day["2026-10-13"], 2.0)

    def test_summary_handles_dst_end_night(self):
        Clock.objects.create(
            user=self.user,
            clock_in=datetime(2026, 10, 25, 0, 0, tzinfo=PARIS),
            clock_out=datetime(2026, 10, 25, 6, 0, tzinfo=PARIS),
            work_mode="office",
        )
        response = self.client.get(
            self.url,
            {"date_from": "2026-10-25T00:00:00+02:00", "date_to": "2026-10-26T00:00:00+01:00"},
        )
        self.assertEqual(response.data["total_hours"], 7.0)


class ClockHistoryTests(APITestCase):
    def setUp(self):
        self.url = reverse("clock-me")
        self.user = UserFactory()
        self.client.force_authenticate(self.user)

    def test_history_is_scoped_to_me_and_paginated(self):
        today = timezone.localdate()
        mine = today - timedelta(days=3)
        other = today - timedelta(days=2)
        _clock(self.user, mine.year, mine.month, mine.day, 9, 0, 17, 0)
        _clock(self.user, other.year, other.month, other.day, 9, 0, 17, 0)
        _clock(UserFactory(), mine.year, mine.month, mine.day, 9, 0, 17, 0)

        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 2)

    def test_history_unauthenticated_returns_401(self):
        self.client.force_authenticate(None)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class ClockReviewTests(APITestCase):
    def setUp(self):
        self.url = reverse("clock-me-review")
        self.user = UserFactory()
        self.client.force_authenticate(self.user)

    def test_review_lists_only_needs_review(self):
        today = timezone.localdate()
        done = today - timedelta(days=3)
        pending = today - timedelta(days=2)
        _clock(self.user, done.year, done.month, done.day, 9, 0, 17, 0)
        _clock(self.user, pending.year, pending.month, pending.day, 9, 0, needs_review=True)

        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)

    def test_review_leaves_out_a_clock_already_replaced(self):
        day = timezone.localdate() - timedelta(days=2)
        _clock(
            self.user,
            day.year,
            day.month,
            day.day,
            9,
            0,
            needs_review=True,
            status=Clock.Status.SUPERSEDED,
        )
        self.assertEqual(self.client.get(self.url).data["count"], 0)

    def test_review_unauthenticated_returns_401(self):
        self.client.force_authenticate(None)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class ClockCurrentTests(APITestCase):
    def setUp(self):
        self.url = reverse("clock-me-current")
        self.user = UserFactory()
        self.client.force_authenticate(self.user)

    def test_current_returns_open_clock_when_clocked_in(self):
        _clock(self.user, 2026, 10, 12, 9, 0)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(response.data)
        self.assertIsNone(response.data["clock_out"])
        self.assertEqual(response.data["status"], "active")

    def test_current_returns_null_when_not_clocked_in(self):
        _clock(self.user, 2026, 10, 12, 9, 0, 17, 0)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data)

    def test_current_is_null_with_no_clocks_at_all(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data)

    def test_current_ignores_other_users_open_clock(self):
        _clock(UserFactory(), 2026, 10, 12, 9, 0)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data)

    def test_current_unauthenticated_returns_401(self):
        self.client.force_authenticate(None)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
