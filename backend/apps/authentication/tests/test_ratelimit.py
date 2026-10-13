# pyright: reportAttributeAccessIssue=false

from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.users.tests.factories import UserFactory


@override_settings(
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
)
class LoginRateLimitTests(APITestCase):
    def setUp(self):
        cache.clear()                       
        self.url = reverse("auth-login")
        self.password = "TestPass123!"
        self.user = UserFactory(email="ratelimit@primebank.com", password=self.password)

    def _bad_login(self):
        return self.client.post(
            self.url,
            {"email": self.user.email, "password": "WrongPass999!"},
            format="json",
        )

    def test_sixth_attempt_is_rate_limited(self):
        for _ in range(5):
            response = self._bad_login()
            self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        response = self._bad_login()
        self.assertEqual(response.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_rate_limit_is_per_email(self):
        for _ in range(6):
            self._bad_login()

        other = UserFactory(email="other@primebank.com", password=self.password)
        response = self.client.post(
            self.url,
            {"email": other.email, "password": "WrongPass999!"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)