# pyright: reportAttributeAccessIssue=false

from unittest.mock import patch

from django.test import TestCase

from apps.notifications.catalog import MESSAGES, render_message
from apps.notifications.models import Notification
from apps.notifications.services import mark_all_as_read, mark_as_read, notify
from apps.users.models import UserPreferences
from apps.users.tests.factories import UserFactory

PAYLOADS = {
    "account_created": {},
    "clock_in_reminder": {"start": "09:00"},
    "clock_out_reminder": {"end": "18:00"},
    "long_shift_warning": {"start": "08:00", "duration": "9 h 30"},
    "incomplete_clock": {"date": "15/12/2026", "start": "08:02"},
    "clock_needs_review": {"employee_name": "Ana L", "date": "15/12/2026", "start": "08:02"},
    "missing_setup": {"date": "15/12/2026", "missing": "sans contrat"},
    "setup_needs_review": {
        "employee_name": "Ana L",
        "date": "15/12/2026",
        "missing": "sans contrat",
    },
    "correction_submitted": {"employee_name": "Jean Dupont", "date": "15/12/2026"},
    "correction_decided": {"date": "2026-10-22", "decision": "approuvée"},
    "corrections_reminder": {"waiting": "2 demandes attendent", "until": "31/12/2026"},
    "compliance_alert": {"detail": "11h travaillées"},
    "role_changed": {"role": "manager"},
    "team_changed": {"team_name": "Support"},
    "remote_requested": {"employee_name": "Alice Martin", "date": "2026-01-05"},
    "leave_requested": {"employee_name": "Alice Martin", "period": "le 05/01/2026"},
    "leave_decided": {"period": "le 05/01/2026", "decision": "approved"},
    "remote_decided": {"date": "2026-01-05", "decision": "approved"},
    "feedback_received": {"category": "Idée", "author_name": "Ana L", "excerpt": "Un export"},
    "mfa_enabled": {},
    "mfa_disabled": {},
    "mfa_recovery_code_used": {"left": 7},
}


class CatalogTests(TestCase):
    def test_every_catalog_type_renders(self):
        """Each type in the catalog produces a non-empty title and body."""
        for type_ in MESSAGES:
            title, body = render_message(type_, PAYLOADS[type_])
            self.assertTrue(title)
            self.assertTrue(body)
            self.assertNotIn("{", body)

    def test_unknown_type_raises(self):
        with self.assertRaises(ValueError):
            render_message("type_inexistant", {})

    def test_missing_payload_key_raises(self):
        with self.assertRaises(ValueError):
            render_message("role_changed", {})


class NotifyTests(TestCase):
    def setUp(self):
        self.user = UserFactory()

    def test_notify_creates_notification(self):
        notification, created = notify(self.user, "role_changed", {"role": "manager"})
        self.assertTrue(created)
        self.assertEqual(notification.user, self.user)
        self.assertIsNone(notification.read_at)
        self.assertEqual(notification.channels, ["in_app", "email"])

    def test_notify_accepts_custom_channels(self):
        notification, _ = notify(
            self.user, "compliance_alert", {"detail": "11h"}, channels=["push"]
        )
        self.assertEqual(notification.channels, ["push"])

    def test_no_email_when_the_person_turned_it_off(self):
        UserPreferences.objects.create(user=self.user, channel_email=False)
        notification, _ = notify(self.user, "role_changed", {"role": "manager"})
        self.assertEqual(notification.channels, ["in_app"])

    def test_account_creation_is_always_emailed(self):
        UserPreferences.objects.create(user=self.user, channel_email=False)
        notification, _ = notify(self.user, "account_created", {})
        self.assertEqual(notification.channels, ["in_app", "email"])

    def test_email_is_kept_when_the_person_wants_it(self):
        UserPreferences.objects.create(user=self.user, channel_email=True)
        notification, _ = notify(self.user, "role_changed", {"role": "manager"})
        self.assertEqual(notification.channels, ["in_app", "email"])

    def test_dedup_key_makes_notify_idempotent(self):
        """Second call with the same key: no new line."""
        first, c1 = notify(self.user, "role_changed", {"role": "manager"}, dedup_key="k1")
        second, c2 = notify(self.user, "role_changed", {"role": "manager"}, dedup_key="k1")

        self.assertTrue(c1)
        self.assertFalse(c2)
        self.assertEqual(first.id, second.id)
        self.assertEqual(Notification.objects.count(), 1)

    def test_without_dedup_key_each_call_creates_a_row(self):
        notify(self.user, "role_changed", {"role": "manager"})
        notify(self.user, "role_changed", {"role": "admin"})
        self.assertEqual(Notification.objects.count(), 2)

    @patch("apps.notifications.services.uuid.uuid4")
    def test_unexpected_integrity_error_is_reraised(self, mock_uuid):
        """Une collision hors dedup volontaire ne doit pas être avalée."""
        mock_uuid.return_value.hex = "collision"
        notify(self.user, "role_changed", {"role": "manager"})
        with self.assertRaises(Exception):
            notify(self.user, "role_changed", {"role": "admin"})

    def test_decision_is_translated(self):
        _, body = render_message("remote_decided", {"date": "2026-01-05", "decision": "approved"})
        self.assertIn("approuvée", body)

    def test_a_comment_is_quoted_after_the_message(self):
        payload = {"date": "05/01/2026", "decision": "rejected", "comment": " Trop tard "}
        _, body = render_message("correction_decided", payload)
        self.assertEqual(body, "Votre demande du 05/01/2026 a été refusée. Motif : « Trop tard »")

    def test_an_empty_comment_adds_nothing(self):
        payload = {"date": "05/01/2026", "decision": "approved", "comment": ""}
        _, body = render_message("correction_decided", payload)
        self.assertEqual(body, "Votre demande du 05/01/2026 a été approuvée.")


class MarkAsReadTests(TestCase):
    def setUp(self):
        self.user = UserFactory()

    def test_mark_as_read_sets_date(self):
        notification, _ = notify(self.user, "role_changed", {"role": "manager"})
        updated = mark_as_read(self.user, notification.id)
        self.assertIsNotNone(updated.read_at)

    def test_mark_as_read_is_idempotent(self):
        """Marking twice does not shift the playback timestamp."""
        notification, _ = notify(self.user, "role_changed", {"role": "manager"})
        first = mark_as_read(self.user, notification.id).read_at
        second = mark_as_read(self.user, notification.id).read_at
        self.assertEqual(first, second)

    def test_mark_all_as_read_returns_count(self):
        notify(self.user, "role_changed", {"role": "manager"})
        notify(self.user, "team_changed", {"team_name": "Support"})
        self.assertEqual(mark_all_as_read(self.user), 2)
        self.assertEqual(mark_all_as_read(self.user), 0)
