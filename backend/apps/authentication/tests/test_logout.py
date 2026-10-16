# pyright: reportAttributeAccessIssue=false

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from apps.users.tests.factories import UserFactory


class LogoutTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-logout")
        self.refresh_url = reverse("auth-refresh")
        self.user = UserFactory()

    def _authenticate(self):
        """Put a valide access in the header, like a connected client."""
        refresh = RefreshToken.for_user(self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")
        return refresh

    def test_logout_returns_205(self):
        refresh = self._authenticate()
        response = self.client.post(
            self.url,
            {"refresh": str(refresh)},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_205_RESET_CONTENT)

    def test_blacklisted_refresh_is_rejected_afterwards(self):
        refresh = self._authenticate()
        self.client.post(self.url, {"refresh": str(refresh)}, format="json")

        response = self.client.post(
            self.refresh_url,
            {"refresh": str(refresh)},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_without_authentication_returns_401(self):
        refresh = RefreshToken.for_user(self.user)
        response = self.client.post(
            self.url,
            {"refresh": str(refresh)},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_invalid_refresh_returns_400(self):
        self._authenticate()
        response = self.client.post(
            self.url,
            {"refresh": "not-a-real-token"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
