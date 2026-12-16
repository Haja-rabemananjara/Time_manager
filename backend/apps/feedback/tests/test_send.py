# pyright: reportAttributeAccessIssue=false

from unittest import mock

from django.core.cache import cache
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.feedback.models import Feedback
from apps.notifications.models import Notification
from apps.users.tests.factories import AdminFactory, UserFactory


class SendFeedbackTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.url = reverse("feedback-list")
        self.user = UserFactory()
        self.client.force_authenticate(self.user)

    def test_any_user_sends_feedback(self):
        response = self.client.post(
            self.url,
            {"category": "idea", "message": "  Un export PDF  ", "page": "/settings"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["status"], "new")
        feedback = Feedback.objects.get()
        self.assertEqual(feedback.author, self.user)
        self.assertEqual(feedback.message, "Un export PDF")
        self.assertEqual(feedback.page, "/settings")

    def test_the_page_is_optional(self):
        response = self.client.post(
            self.url, {"category": "bug", "message": "Le bouton ne répond pas"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Feedback.objects.get().page, "")

    def test_the_author_cannot_be_chosen(self):
        other = UserFactory()
        self.client.post(
            self.url,
            {"category": "other", "message": "Merci", "author": str(other.pk), "status": "done"},
            format="json",
        )
        feedback = Feedback.objects.get()
        self.assertEqual(feedback.author, self.user)
        self.assertEqual(feedback.status, Feedback.Status.NEW)

    def test_refuses_an_empty_message(self):
        response = self.client.post(self.url, {"category": "bug", "message": "   "}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(Feedback.objects.exists())

    def test_refuses_a_message_too_long(self):
        response = self.client.post(
            self.url, {"category": "bug", "message": "a" * 2001}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_refuses_an_unknown_category(self):
        response = self.client.post(
            self.url, {"category": "spam", "message": "Bonjour"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_needs_to_be_logged_in(self):
        self.client.force_authenticate(None)
        response = self.client.post(self.url, {"category": "bug", "message": "x"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_limited_per_hour(self):
        body = {"category": "idea", "message": "Encore une idée"}
        with mock.patch("apps.feedback.views.FeedbackThrottle.rate", "1/hour"):
            self.assertEqual(self.client.post(self.url, body, format="json").status_code, 201)
            response = self.client.post(self.url, body, format="json")
        self.assertEqual(response.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertGreater(int(response["Retry-After"]), 0)
        self.assertEqual(Feedback.objects.count(), 1)

    def test_the_admins_are_told(self):
        admin = AdminFactory()
        self.client.post(self.url, {"category": "bug", "message": "Oups"}, format="json")
        self.assertTrue(Notification.objects.filter(user=admin, type="feedback_received").exists())
