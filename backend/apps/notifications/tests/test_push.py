# pyright: reportAttributeAccessIssue=false

from unittest import mock

from django.test import TestCase, override_settings
from pywebpush import WebPushException

from apps.notifications.models import PushSubscription
from apps.notifications.push import push_enabled, send_push
from apps.notifications.services import notify
from apps.users.tests.factories import UserFactory

KEYS = {"VAPID_PRIVATE_KEY": "priv", "VAPID_PUBLIC_KEY": "pub"}
ALERT = {"detail": "48 h dépassées"}


def make_sub(user, n=1):
    return PushSubscription.objects.create(
        user=user, endpoint=f"https://push.example.com/{n}", p256dh_key="k", auth_key="a"
    )


def gone(status_code):
    response = mock.Mock(status_code=status_code)
    return WebPushException("boom", response=response)


@override_settings(**KEYS)
class SendPushTests(TestCase):
    def setUp(self):
        self.user = UserFactory()

    def test_sends_to_every_subscription_and_stamps_the_notification(self):
        make_sub(self.user, 1)
        make_sub(self.user, 2)
        with mock.patch("apps.notifications.push.webpush") as webpush:
            notification, _ = notify(self.user, "compliance_alert", ALERT)
            sent = send_push(notification)
        self.assertEqual(sent, 2)
        self.assertEqual(webpush.call_count, 2)
        self.assertEqual(webpush.call_args.kwargs["ttl"], 86400)
        notification.refresh_from_db()
        self.assertIsNotNone(notification.push_sent_at)

    def test_purges_subscription_on_410_gone(self):
        make_sub(self.user)
        notification, _ = notify(self.user, "compliance_alert", ALERT)
        with mock.patch("apps.notifications.push.webpush", side_effect=gone(410)):
            self.assertEqual(send_push(notification), 0)
        self.assertEqual(PushSubscription.objects.count(), 0)

    def test_keeps_subscription_on_other_errors(self):
        make_sub(self.user)
        notification, _ = notify(self.user, "compliance_alert", ALERT)
        with mock.patch("apps.notifications.push.webpush", side_effect=gone(500)):
            self.assertEqual(send_push(notification), 0)
        self.assertEqual(PushSubscription.objects.count(), 1)

    def test_unexpected_error_never_raises(self):
        make_sub(self.user)
        notification, _ = notify(self.user, "compliance_alert", ALERT)
        with mock.patch("apps.notifications.push.webpush", side_effect=RuntimeError("x")):
            self.assertEqual(send_push(notification), 0)
        self.assertEqual(PushSubscription.objects.count(), 1)

    def test_no_subscription_sends_nothing(self):
        notification, _ = notify(self.user, "compliance_alert", ALERT)
        with mock.patch("apps.notifications.push.webpush") as webpush:
            self.assertEqual(send_push(notification), 0)
        webpush.assert_not_called()
        notification.refresh_from_db()
        self.assertIsNone(notification.push_sent_at)


class PushDisabledTests(TestCase):
    @override_settings(VAPID_PRIVATE_KEY="", VAPID_PUBLIC_KEY="")
    def test_disabled_without_keys(self):
        user = UserFactory()
        make_sub(user)
        notification, _ = notify(user, "compliance_alert", ALERT)
        with mock.patch("apps.notifications.push.webpush") as webpush:
            self.assertEqual(send_push(notification), 0)
        webpush.assert_not_called()
        self.assertFalse(push_enabled())


@override_settings(**KEYS)
class NotifyPushChannelTests(TestCase):
    def setUp(self):
        self.user = UserFactory()

    def test_compliance_alert_gets_the_push_channel(self):
        notification, _ = notify(self.user, "compliance_alert", ALERT)
        self.assertIn("push", notification.channels)

    def test_other_types_do_not_get_push(self):
        notification, _ = notify(self.user, "role_changed", {"role": "manager"})
        self.assertNotIn("push", notification.channels)

    def test_notify_sends_the_push_on_commit(self):
        make_sub(self.user)
        with mock.patch("apps.notifications.push.webpush") as webpush:
            with self.captureOnCommitCallbacks(execute=True):
                notify(self.user, "compliance_alert", ALERT)
        webpush.assert_called_once()
