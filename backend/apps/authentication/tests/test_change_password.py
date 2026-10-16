# pyright: reportAttributeAccessIssue=false

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.users.tests.factories import UserFactory


class ChangePasswordTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-change-password")
        self.old_password = "OldPass12345!"
        self.new_password = "NewPass45678!"
        self.user = UserFactory(password=self.old_password)

    def test_change_password_success_returns_204(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            self.url,
            {"old_password": self.old_password, "new_password": self.new_password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(self.new_password))

    def test_wrong_old_password_returns_400(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            self.url,
            {"old_password": "WrongOld999!", "new_password": self.new_password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(self.old_password))

    def test_weak_new_password_returns_400(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            self.url,
            {"old_password": self.old_password, "new_password": "123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unauthenticated_returns_401(self):
        response = self.client.post(
            self.url,
            {"old_password": self.old_password, "new_password": self.new_password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_missing_fields_returns_400(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            self.url,
            {"old_password": self.old_password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
