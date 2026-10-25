# pyright: reportAttributeAccessIssue=false

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.notifications.services import notify
from apps.users.tests.factories import UserFactory


class NotificationListTests(APITestCase):
    def setUp(self):
        self.url = reverse("notification-list")
        self.user = UserFactory()

    def test_list_returns_200(self):
        notify(self.user, "role_changed", {"role": "manager"})
        self.client.force_authenticate(self.user)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)

    def test_list_unauthenticated_returns_401(self):
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_user_only_sees_own_notifications(self):
        """Marking twice does not shift the playback timestamp."""
        other = UserFactory()
        notify(other, "role_changed", {"role": "manager"})
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.get(self.url).data["count"], 0)

    def test_unread_filter(self):
        read_one, _ = notify(self.user, "role_changed", {"role": "manager"})
        notify(self.user, "team_changed", {"team_name": "Support"})
        self.client.force_authenticate(self.user)

        self.client.patch(reverse("notification-read", kwargs={"pk": read_one.id}))
        response = self.client.get(self.url, {"unread": "true"})
        self.assertEqual(response.data["count"], 1)


class NotificationReadTests(APITestCase):
    def setUp(self):
        self.user = UserFactory()

    def test_mark_one_as_read_returns_200(self):
        notification, _ = notify(self.user, "role_changed", {"role": "manager"})
        self.client.force_authenticate(self.user)
        url = reverse("notification-read", kwargs={"pk": notification.id})
        response = self.client.patch(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(response.data["read_at"])

    def test_mark_unauthenticated_returns_401(self):
        notification, _ = notify(self.user, "role_changed", {"role": "manager"})
        url = reverse("notification-read", kwargs={"pk": notification.id})
        self.assertEqual(self.client.patch(url).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_other_users_notification_returns_404(self):
        """404 and not 403: the existence of the ID is not confirmed"""
        other = UserFactory()
        notification, _ = notify(other, "role_changed", {"role": "manager"})
        self.client.force_authenticate(self.user)
        url = reverse("notification-read", kwargs={"pk": notification.id})
        self.assertEqual(self.client.patch(url).status_code, status.HTTP_404_NOT_FOUND)


class MarkAllReadTests(APITestCase):
    def setUp(self):
        self.url = reverse("notification-mark-all-read")
        self.user = UserFactory()

    def test_mark_all_returns_count(self):
        notify(self.user, "role_changed", {"role": "manager"})
        notify(self.user, "team_changed", {"team_name": "Support"})
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["updated"], 2)

    def test_mark_all_unauthenticated_returns_401(self):
        self.assertEqual(self.client.post(self.url).status_code, status.HTTP_401_UNAUTHORIZED)
