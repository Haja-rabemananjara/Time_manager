# pyright: reportAttributeAccessIssue=false

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.feedback.models import Feedback
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory


class FeedbackListTests(APITestCase):
    def setUp(self):
        self.url = reverse("feedback-list")
        self.author = UserFactory()
        self.bug = Feedback.objects.create(author=self.author, category="bug", message="A")
        self.idea = Feedback.objects.create(
            author=None, category="idea", message="B", status="done"
        )
        self.client.force_authenticate(AdminFactory())

    def test_an_admin_reads_all_feedback_newest_first(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 2)
        first, second = response.data["results"]
        self.assertEqual(first["id"], str(self.idea.id))
        self.assertIsNone(first["author"])
        self.assertEqual(second["author"]["email"], self.author.email)

    def test_filters_by_status_and_category(self):
        response = self.client.get(self.url, {"status": "new"})
        self.assertEqual([r["id"] for r in response.data["results"]], [str(self.bug.id)])
        response = self.client.get(self.url, {"category": "idea"})
        self.assertEqual([r["id"] for r in response.data["results"]], [str(self.idea.id)])

    def test_refuses_an_unknown_filter_value(self):
        response = self.client.get(self.url, {"status": "lost"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_reserved_to_admins(self):
        for user in (UserFactory(), ManagerFactory()):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)


class FeedbackStatusTests(APITestCase):
    def setUp(self):
        self.feedback = Feedback.objects.create(category="bug", message="Le menu se ferme")
        self.url = reverse("feedback-detail", args=[self.feedback.id])
        self.client.force_authenticate(AdminFactory())

    def test_an_admin_marks_feedback_done(self):
        response = self.client.patch(self.url, {"status": "done"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.feedback.refresh_from_db()
        self.assertEqual(self.feedback.status, Feedback.Status.DONE)

    def test_only_the_status_changes(self):
        self.client.patch(
            self.url, {"status": "read", "message": "Autre", "category": "idea"}, format="json"
        )
        self.feedback.refresh_from_db()
        self.assertEqual(self.feedback.status, Feedback.Status.READ)
        self.assertEqual(self.feedback.message, "Le menu se ferme")
        self.assertEqual(self.feedback.category, Feedback.Category.BUG)

    def test_refuses_an_unknown_status(self):
        response = self.client.patch(self.url, {"status": "lost"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_reserved_to_admins(self):
        self.client.force_authenticate(UserFactory())
        response = self.client.patch(self.url, {"status": "done"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_put_is_not_allowed(self):
        response = self.client.put(self.url, {"status": "done"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
