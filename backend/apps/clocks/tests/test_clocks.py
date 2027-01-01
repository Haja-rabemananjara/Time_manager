# pyright: reportAttributeAccessIssue=false

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.absences.models import Absence
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.users.tests.factories import UserFactory


class ClockInTests(APITestCase):
    def setUp(self):
        self.url = reverse("clock-in")
        self.user = UserFactory()

    def test_clock_in_returns_201(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url, {"work_mode": "office"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["status"], "active")
        self.assertIsNone(response.data["clock_out"])

    def test_clock_in_on_a_working_day_says_nothing(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url, {"work_mode": "office"}, format="json")
        self.assertIs(response.data["day_off"], False)

    def test_clock_in_on_leave_is_accepted_and_told(self):
        today = timezone.localdate(timezone=LOCAL_TZ)
        Absence.objects.create(
            user=self.user,
            created_by=self.user,
            type="paid_leave",
            start_date=today,
            end_date=today,
        )
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url, {"work_mode": "office"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIs(response.data["day_off"], True)

    def test_clock_in_uses_server_time(self):
        self.client.force_authenticate(self.user)
        before = timezone.now()
        self.client.post(self.url, {"work_mode": "office"}, format="json")
        after = timezone.now()
        clock = Clock.objects.get(user=self.user)
        self.assertGreaterEqual(clock.clock_in, before)
        self.assertLessEqual(clock.clock_in, after)

    def test_double_clock_in_returns_200_same_clock(self):
        self.client.force_authenticate(self.user)
        first = self.client.post(self.url, {"work_mode": "office"}, format="json")
        second = self.client.post(self.url, {"work_mode": "remote"}, format="json")

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual(Clock.objects.filter(user=self.user).count(), 1)

    def test_second_clock_in_keeps_the_first_arrival(self):
        self.client.force_authenticate(self.user)
        self.client.post(self.url, {"work_mode": "office"}, format="json")
        first = Clock.objects.get(user=self.user)

        self.client.post(self.url, {"work_mode": "remote"}, format="json")

        again = Clock.objects.get(user=self.user)
        self.assertEqual(again.clock_in, first.clock_in)
        self.assertEqual(again.work_mode, "office")

    def test_clock_in_after_departure_opens_a_new_clock(self):
        self.client.force_authenticate(self.user)
        first = self.client.post(self.url, {"work_mode": "office"}, format="json")
        self.client.post(reverse("clock-out"))

        second = self.client.post(self.url, {"work_mode": "office"}, format="json")

        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertNotEqual(second.data["id"], first.data["id"])

    def test_clock_in_invalid_work_mode_returns_400(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url, {"work_mode": "beach"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_clock_in_unauthenticated_returns_401(self):
        response = self.client.post(self.url, {"work_mode": "office"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_five_rapid_clock_ins_create_single_clock(self):
        self.client.force_authenticate(self.user)
        responses = [
            self.client.post(self.url, {"work_mode": "office"}, format="json") for _ in range(5)
        ]

        self.assertEqual(responses[0].status_code, status.HTTP_201_CREATED)
        for r in responses[1:]:
            self.assertEqual(r.status_code, status.HTTP_200_OK)
            self.assertEqual(r.data["id"], responses[0].data["id"])

        from apps.clocks.models import Clock

        self.assertEqual(Clock.objects.filter(user=self.user).count(), 1)


class ClockOutTests(APITestCase):
    def setUp(self):
        self.in_url = reverse("clock-in")
        self.out_url = reverse("clock-out")
        self.user = UserFactory()

    def test_clock_out_returns_200(self):
        self.client.force_authenticate(self.user)
        self.client.post(self.in_url, {"work_mode": "office"}, format="json")
        response = self.client.post(self.out_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(response.data["clock_out"])

    def test_clock_out_without_open_returns_400(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(self.out_url)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["code"], "no_open_clock")

    def test_clock_out_unauthenticated_returns_401(self):
        response = self.client.post(self.out_url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
