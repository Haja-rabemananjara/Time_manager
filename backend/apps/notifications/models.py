import uuid

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.db import models


class Channel(models.TextChoices):
    IN_APP = "in_app", "In-app"
    EMAIL = "email", "Email"
    PUSH = "push", "Push"


class Notification(models.Model):
    class Type(models.TextChoices):
        ACCOUNT_CREATED = "account_created", "Account created"
        CLOCK_IN_REMINDER = "clock_in_reminder", "Clock-in reminder"
        CLOCK_OUT_REMINDER = "clock_out_reminder", "Clock-out reminder"
        LONG_SHIFT_WARNING = "long_shift_warning", "Long shift warning"
        INCOMPLETE_CLOCK = "incomplete_clock", "Incomplete clock"
        CLOCK_NEEDS_REVIEW = "clock_needs_review", "Clock needs review"
        SCHEDULE_MISMATCH = "schedule_mismatch", "Schedule mismatch"
        REMOTE_REQUESTED = "remote_requested", "Remote requested"
        REMOTE_DECIDED = "remote_decided", "Remote decided"
        LEAVE_REQUESTED = "leave_requested", "Leave requested"
        LEAVE_DECIDED = "leave_decided", "Leave decided"
        CORRECTION_SUBMITTED = "correction_submitted", "Correction submitted"
        CORRECTION_DECIDED = "correction_decided", "Correction decided"
        CORRECTIONS_REMINDER = "corrections_reminder", "Corrections reminder"
        COMPLIANCE_ALERT = "compliance_alert", "Compliance alert"
        ROLE_CHANGED = "role_changed", "Role changed"
        TEAM_CHANGED = "team_changed", "Team changed"
        FEEDBACK_RECEIVED = "feedback_received", "Feedback received"
        MISSING_SETUP = "missing_setup", "Missing team or contract"
        SETUP_NEEDS_REVIEW = "setup_needs_review", "Setup needs review"
        MFA_ENABLED = "mfa_enabled", "Two-step sign-in enabled"
        MFA_DISABLED = "mfa_disabled", "Two-step sign-in disabled"
        MFA_RECOVERY_CODE_USED = "mfa_recovery_code_used", "Recovery code used"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    type = models.CharField(max_length=30, choices=Type.choices)
    title = models.CharField(max_length=200)
    body = models.TextField()
    payload = models.JSONField(default=dict, blank=True)
    channels = ArrayField(
        models.CharField(max_length=10, choices=Channel.choices),
        default=list,
    )
    dedup_key = models.CharField(
        max_length=200,
        unique=True,
        help_text="Empêche d'envoyer deux fois le même rappel.",
    )
    read_at = models.DateTimeField(null=True, blank=True)
    email_sent_at = models.DateTimeField(null=True, blank=True)
    push_sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["user", "created_at"],
                condition=models.Q(read_at__isnull=True),
                name="notification_unread_idx",
            ),
        ]

    def __str__(self):
        return f"{self.type} - {self.user}"


class PushSubscription(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="push_subscriptions",
    )
    endpoint = models.CharField(max_length=500, unique=True)
    p256dh_key = models.CharField(max_length=255)
    auth_key = models.CharField(max_length=255)
    user_agent = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Push subscription of {self.user}"
