from unittest import mock

from django.core.cache import cache
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.users.tests.factories import UserFactory

# Instant fixe : tous les appels d'un test tombent dans la même fenêtre d'une minute.
FROZEN_TIME = 1_800_000_000


@mock.patch("django_ratelimit.core.time.time", return_value=FROZEN_TIME)
class ClockRateLimitTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = UserFactory()
        self.client.force_authenticate(self.user)
        self.clock_in = reverse("clock-in")
        self.clock_out = reverse("clock-out")

    def post_clock_in(self):
        return self.client.post(self.clock_in, {"work_mode": "office"}, format="json")

    def test_eleventh_post_in_a_minute_gets_429(self, _time):
        for _ in range(10):
            self.assertNotEqual(self.post_clock_in().status_code, 429)

        response = self.post_clock_in()

        self.assertEqual(response.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertEqual(response.data["error"]["code"], "throttled")
        self.assertRegex(
            response.data["error"]["message"],
            r"^Trop de pointages, réessayez dans \d+ secondes$",
        )
        self.assertGreater(int(response["Retry-After"]), 0)

    def test_clock_in_and_out_share_the_same_limit(self, _time):
        for _ in range(5):
            self.post_clock_in()
            self.client.post(self.clock_out)

        response = self.client.post(self.clock_out)

        self.assertEqual(response.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_limit_is_per_user(self, _time):
        for _ in range(11):
            self.post_clock_in()

        self.client.force_authenticate(UserFactory())
        response = self.post_clock_in()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_limit_resets_after_a_minute(self, time_mock):
        for _ in range(11):
            self.post_clock_in()

        time_mock.return_value = FROZEN_TIME + 60
        response = self.post_clock_in()

        self.assertNotEqual(response.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_reading_history_is_not_limited(self, _time):
        for _ in range(11):
            self.post_clock_in()

        response = self.client.get(reverse("clock-me"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
