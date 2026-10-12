import uuid

from django.conf import settings
from django.db import models


class WorkMode(models.TextChoices):
    OFFICE = "office", "Office"
    REMOTE = "remote", "Remote"


class Schedule(models.Model):
    class Type(models.TextChoices):
        WORK = "work", "Work"
        LEAVE = "leave", "Leave"
        SICK = "sick", "Sick"
        TRAINING = "training", "Training"

    class RemoteStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="schedules",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_schedules",
    )
    date = models.DateField()
    planned_start = models.TimeField()
    planned_end = models.TimeField()
    type = models.CharField(max_length=10, choices=Type.choices, default=Type.WORK)
    work_mode = models.CharField(
        max_length=10,
        choices=WorkMode.choices,
        default=WorkMode.OFFICE,
    )
    remote_status = models.CharField(
        max_length=10,
        choices=RemoteStatus.choices,
        blank=True,
        default="",
        help_text="Rempli uniquement pour un jour en télétravail.",
    )
    remote_requested_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["date", "planned_start"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "date"],
                name="schedule_one_per_user_per_day",
            ),
            models.CheckConstraint(
                condition=models.Q(planned_end__gt=models.F("planned_start")),
                name="schedule_end_after_start",
            ),
            models.CheckConstraint(
                condition=models.Q(remote_status="") | models.Q(work_mode="remote"),
                name="schedule_remote_status_only_if_remote",
            ),
        ]

    def __str__(self):
        return f"{self.user} - {self.date}"
