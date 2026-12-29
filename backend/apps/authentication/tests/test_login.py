# pyright: reportAttributeAccessIssue=false

from datetime import timedelta

import jwt
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.authentication.models import Session
from apps.users.tests.factories import UserFactory


class LoginTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-login")
        self.password = "TestPass123!"
        self.user = UserFactory(email="employee@primebank.com", password=self.password)

    def test_login_success_returns_200_and_tokens(self):
        response = self.client.post(
            self.url,
            {"email": self.user.email, "password": self.password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    def test_login_wrong_password_returns_401(self):
        response = self.client.post(
            self.url,
            {"email": self.user.email, "password": "WrongPass999!"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_login_inactive_user_returns_401(self):
        self.user.is_active = False
        self.user.save()
        response = self.client.post(
            self.url,
            {"email": self.user.email, "password": self.password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_login_missing_password_returns_400(self):
        response = self.client.post(
            self.url,
            {"email": self.user.email},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class LoginSessionTests(APITestCase):
    def setUp(self):
        self.user = UserFactory(password="TestPass123!")

    def login(self, agent="Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36"):
        return self.client.post(
            reverse("auth-login"),
            {"email": self.user.email, "password": "TestPass123!"},
            format="json",
            HTTP_USER_AGENT=agent,
        )

    def test_a_login_opens_a_session_named_after_the_device(self):
        response = self.login()
        session = Session.objects.get(user=self.user)
        self.assertEqual(session.device, "Chrome sur Windows")
        for name in ("access", "refresh"):
            claims = jwt.decode(response.data[name], options={"verify_signature": False})
            self.assertEqual(claims["sid"], str(session.id))

    def test_each_login_is_its_own_session(self):
        self.login()
        self.login(agent="Safari/605 (iPhone)")
        self.assertEqual(Session.objects.filter(user=self.user).count(), 2)

    def test_a_session_unused_for_a_week_is_forgotten(self):
        old = Session.objects.create(user=self.user, device="Firefox")
        Session.objects.filter(pk=old.pk).update(last_seen_at=timezone.now() - timedelta(days=8))
        self.login()
        self.assertFalse(Session.objects.filter(pk=old.pk).exists())

    def test_a_failed_login_opens_nothing(self):
        self.client.post(
            reverse("auth-login"),
            {"email": self.user.email, "password": "nope"},
            format="json",
        )
        self.assertFalse(Session.objects.exists())
