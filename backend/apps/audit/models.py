import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class AuditLogImmutableError(Exception):
    """Raised on any attempt to modify or delete an audit line."""


class AuditLogQuerySet(models.QuerySet):
    """Append-only: lines can be created and read, never changed or removed."""

    def update(self, **kwargs):
        raise AuditLogImmutableError("Le journal d'audit est en ajout seul.")

    def delete(self):
        raise AuditLogImmutableError("Le journal d'audit est en ajout seul.")

    def purge_in_development(self):
        """Deletes the selected lines. Only the demo seed may call this.

        The append-only rule holds for the application. A demo database is
        rebuilt every week, and its accounts cannot be removed while their
        lines point at them, so the seed needs one way out. Outside DEBUG
        there is none.
        """
        if not settings.DEBUG:
            raise AuditLogImmutableError(
                "La purge du journal d'audit est réservée au développement."
            )
        return models.QuerySet.delete(self)


class AuditLog(models.Model):
    class Action(models.TextChoices):
        USER_CREATED = "user_created", "User created"
        USER_UPDATED = "user_updated", "User updated"
        USER_DELETED = "user_deleted", "User deleted"
        USER_ANONYMIZED = "user_anonymized", "User anonymized"
        ROLE_CHANGED = "role_changed", "Role changed"
        TEAM_CREATED = "team_created", "Team created"
        TEAM_UPDATED = "team_updated", "Team updated"
        TEAM_DELETED = "team_deleted", "Team deleted"
        TEAM_MANAGER_REASSIGNED = "team_manager_reassigned", "Team manager reassigned"
        TEAM_MEMBERSHIP_CHANGED = "team_membership_changed", "Team membership changed"
        ABSENCE_CHANGED = "absence_changed", "Absence changed"
        LEAVE_DECIDED = "leave_decided", "Leave decided"
        SCHEDULE_CHANGED = "schedule_changed", "Schedule changed"
        REMOTE_DECIDED = "remote_decided", "Remote decided"
        CLOCK_MARKED_INCOMPLETE = "clock_marked_incomplete", "Clock marked incomplete"
        CORRECTION_DECIDED = "correction_decided", "Correction decided"
        KIOSK_CHANGED = "kiosk_changed", "Kiosk changed"
        SETTINGS_CHANGED = "settings_changed", "Settings changed"
        DATA_EXPORTED = "data_exported", "Data exported"
        ASSISTANT_ASKED = "assistant_asked", "Assistant asked"
        LOGIN_FAILED = "login_failed", "Login failed"
        MFA_CHANGED = "mfa_changed", "Two-step sign-in changed"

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
    occurred_at = models.DateTimeField(default=timezone.now, editable=False)
    details = models.JSONField(default=dict, blank=True)

    objects = AuditLogQuerySet.as_manager()

    class Meta:
        ordering = ["-occurred_at"]
        indexes = [
            models.Index(fields=["entity_type", "entity_id"], name="auditlog_entity_idx"),
            models.Index(fields=["actor", "occurred_at"], name="auditlog_actor_time_idx"),
        ]

    def __str__(self):
        return f"{self.action} - {self.occurred_at}"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise AuditLogImmutableError("Une ligne d'audit existante ne peut pas être modifiée.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise AuditLogImmutableError("Une ligne d'audit ne peut pas être supprimée.")
