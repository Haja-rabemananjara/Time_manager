# pyright: reportAttributeAccessIssue=false

from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.notifications.models import PushSubscription
from apps.notifications.services import notify
from apps.users.tests.factories import UserFactory

PAYLOAD = {
    "endpoint": "https://push.example.com/abc",
    "keys": {"p256dh": "key-1", "auth": "auth-1"},
}


class PushSubscribeTests(APITestCase):
    def setUp(self):
        self.url = reverse("push-subscribe")
        self.user = UserFactory()

    def test_requires_authentication(self):
        self.assertEqual(
            self.client.post(self.url, PAYLOAD, format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_subscribe_creates_subscription(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url, PAYLOAD, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        sub = PushSubscription.objects.get()
        self.assertEqual(sub.user, self.user)
        self.assertEqual(sub.p256dh_key, "key-1")

    def test_subscribe_twice_does_not_duplicate(self):
        self.client.force_authenticate(self.user)
        self.client.post(self.url, PAYLOAD, format="json")
        self.client.post(self.url, PAYLOAD, format="json")
        self.assertEqual(PushSubscription.objects.count(), 1)

    def test_invalid_payload_returns_400(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url, {"endpoint": "pas-une-url"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unsubscribe_removes_own_subscription(self):
        self.client.force_authenticate(self.user)
        self.client.post(self.url, PAYLOAD, format="json")
        response = self.client.delete(self.url, {"endpoint": PAYLOAD["endpoint"]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(PushSubscription.objects.count(), 0)

    def test_cannot_unsubscribe_someone_elses_endpoint(self):
        other = UserFactory()
        self.client.force_authenticate(other)
        self.client.post(self.url, PAYLOAD, format="json")

        self.client.force_authenticate(self.user)
        response = self.client.delete(self.url, {"endpoint": PAYLOAD["endpoint"]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(PushSubscription.objects.count(), 1)


class PushPublicKeyTests(APITestCase):
    def setUp(self):
        self.url = reverse("push-public-key")
        self.client.force_authenticate(UserFactory())

    @override_settings(VAPID_PUBLIC_KEY="public-key-123")
    def test_returns_the_public_key(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["public_key"], "public-key-123")

    @override_settings(VAPID_PUBLIC_KEY="")
    def test_returns_503_when_push_is_not_configured(self):
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_503_SERVICE_UNAVAILABLE)


class ModelStrTests(APITestCase):
    def test_str_of_notification_and_subscription(self):
        user = UserFactory()
        notification, _ = notify(user, "role_changed", {"role": "manager"})
        sub = PushSubscription.objects.create(
            user=user, endpoint="https://push.example.com/x", p256dh_key="k", auth_key="a"
        )
        self.assertIn("role_changed", str(notification))
        self.assertIn("Push subscription", str(sub))
