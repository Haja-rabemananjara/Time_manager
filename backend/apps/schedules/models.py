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
        indexes = [
            models.Index(fields=["user", "date"], name="schedule_user_date_idx"),
        ]
        constraints = [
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


class ScheduleTemplate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="schedule_templates",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_schedule_templates",
    )
    weekday = models.PositiveSmallIntegerField(help_text="1 = lundi, 7 = dimanche.")
    start_time = models.TimeField()
    end_time = models.TimeField()
    valid_from = models.DateField()
    valid_to = models.DateField(null=True, blank=True, help_text="Vide = sans date de fin.")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["user", "weekday", "start_time"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(weekday__gte=1) & models.Q(weekday__lte=7),
                name="scheduletemplate_weekday_range",
            ),
            models.CheckConstraint(
                condition=models.Q(end_time__gt=models.F("start_time")),
                name="scheduletemplate_end_after_start",
            ),
            models.CheckConstraint(
                condition=models.Q(valid_to__gte=models.F("valid_from")),
                name="scheduletemplate_valid_to_after_from",
            ),
        ]

    def __str__(self):
        return f"{self.user} - jour {self.weekday}"
