import uuid

from django.conf import settings
from django.db import models


class AuditLog(models.Model):
    class Action(models.TextChoices):
        USER_CREATED = "user_created", "User created"
        USER_UPDATED = "user_updated", "User updated"
        USER_ANONYMIZED = "user_anonymized", "User anonymized"
        ROLE_CHANGED = "role_changed", "Role changed"
        TEAM_MANAGER_REASSIGNED = "team_manager_reassigned", "Team manager reassigned"
        TEAM_MEMBERSHIP_CHANGED = "team_membership_changed", "Team membership changed"
        SCHEDULE_CHANGED = "schedule_changed", "Schedule changed"
        REMOTE_DECIDED = "remote_decided", "Remote decided"
        CLOCK_MARKED_INCOMPLETE = "clock_marked_incomplete", "Clock marked incomplete"
        CORRECTION_DECIDED = "correction_decided", "Correction decided"
        KIOSK_CHANGED = "kiosk_changed", "Kiosk changed"
        SETTINGS_CHANGED = "settings_changed", "Settings changed"
        DATA_EXPORTED = "data_exported", "Data exported"
        LOGIN_FAILED = "login_failed", "Login failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="audit_logs",
        help_text="Vide = action du système.",
    )
    action = models.CharField(max_length=30, choices=Action.choices)
    entity_type = models.CharField(max_length=50)
    entity_id = models.UUIDField(null=True, blank=True)
    occurred_at = models.DateTimeField(auto_now_add=True)
    details = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-occurred_at"]
        indexes = [
            models.Index(fields=["entity_type", "entity_id"], name="auditlog_entity_idx"),
        ]

    def __str__(self):
        return f"{self.action} - {self.occurred_at}"
