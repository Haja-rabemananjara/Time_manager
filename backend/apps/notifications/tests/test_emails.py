# pyright: reportAttributeAccessIssue=false

from unittest.mock import patch

from django.core import mail
from django.test import TestCase

from apps.notifications.emails import send_notification_email
from apps.notifications.services import notify
from apps.users.tests.factories import UserFactory


class NotificationEmailTests(TestCase):
    def setUp(self):
        self.user = UserFactory()

    def test_email_is_sent_when_email_channel_requested(self):
        with self.captureOnCommitCallbacks(execute=True):
            notification, _ = notify(self.user, "role_changed", {"role": "manager"})

        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [self.user.email])
        self.assertEqual(mail.outbox[0].subject, notification.title)

    def test_email_sent_at_is_stamped(self):
        with self.captureOnCommitCallbacks(execute=True):
            notification, _ = notify(self.user, "role_changed", {"role": "manager"})
        notification.refresh_from_db()
        self.assertIsNotNone(notification.email_sent_at)

    def test_email_has_text_and_html_parts(self):
        """Multipart: text version + HTML alternative (accessibility)."""
        with self.captureOnCommitCallbacks(execute=True):
            notify(self.user, "role_changed", {"role": "manager"})

        message = mail.outbox[0]
        self.assertTrue(message.body)
        self.assertEqual(len(message.alternatives), 1)
        html, content_type = message.alternatives[0]
        self.assertEqual(content_type, "text/html")
        self.assertIn("<html", html)

    def test_specific_template_is_used_when_it_exists(self):
        """account_created` has its own template: its content must appear."""
        with self.captureOnCommitCallbacks(execute=True):
            notify(self.user, "account_created", {"login_url": "http://localhost/login"})

        html = mail.outbox[0].alternatives[0][0]
        self.assertIn("Activer mon compte", html)
        self.assertIn("http://localhost/login", html)

    def test_generic_template_is_used_as_fallback(self):
        """role_changed does not have a dedicated template; base.html is used instead."""
        with self.captureOnCommitCallbacks(execute=True):
            notification, _ = notify(self.user, "role_changed", {"role": "manager"})

        html = mail.outbox[0].alternatives[0][0]
        self.assertIn(notification.body, html)
        self.assertNotIn("Activer mon compte", html)

    def test_user_without_email_is_skipped(self):
        notification, _ = notify(
            self.user, "role_changed", {"role": "manager"}, channels=["in_app"]
        )
        self.user.email = ""
        self.user.save(update_fields=["email"])
        notification.refresh_from_db()

        send_notification_email(notification)

        self.assertEqual(len(mail.outbox), 0)
        self.assertIsNone(notification.email_sent_at)

    @patch("apps.notifications.emails.EmailMultiAlternatives.send")
    def test_smtp_failure_does_not_break_the_caller(self, mock_send):
        """Un SMTP indisponible ne doit pas faire échouer l'action métier."""
        mock_send.side_effect = OSError("SMTP down")

        with self.captureOnCommitCallbacks(execute=True):
            notification, created = notify(self.user, "role_changed", {"role": "manager"})

        self.assertTrue(created)
        notification.refresh_from_db()
        self.assertIsNone(notification.email_sent_at)
