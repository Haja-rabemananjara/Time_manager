# pyright: reportAttributeAccessIssue=false

from datetime import timedelta

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.users.tests.factories import UserFactory


class RefreshTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-refresh")
        self.user = UserFactory()

    def test_refresh_valid_returns_200_and_new_access(self):
        refresh = RefreshToken.for_user(self.user)
        response = self.client.post(
            self.url,
            {"refresh": str(refresh)},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)

    def test_refresh_invalid_token_returns_401(self):
        response = self.client.post(
            self.url,
            {"refresh": "not-a-real-token"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_refresh_expired_token_returns_401(self):
        refresh = RefreshToken.for_user(self.user)
        refresh.set_exp(lifetime=-timedelta(seconds=1))
        response = self.client.post(
            self.url,
            {"refresh": str(refresh)},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_refresh_missing_token_returns_400(self):
        response = self.client.post(self.url, {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)