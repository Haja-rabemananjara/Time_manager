import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.schedules.models import WorkMode


class Kiosk(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    location = models.CharField(max_length=150)
    totp_secret = models.CharField(max_length=255)
    device_key_hash = models.CharField(max_length=128)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.location})"


class Clock(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        INCOMPLETE = "incomplete", "Incomplete"
        SUPERSEDED = "superseded", "Superseded"

    class Source(models.TextChoices):
        MANUAL = "manual", "Manual"
        QR = "qr", "QR code"
        BADGE = "badge", "Badge"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="clocks",
    )
    kiosk = models.ForeignKey(
        Kiosk,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="clocks",
    )
    clock_out_kiosk = models.ForeignKey(
        Kiosk,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="clock_outs",
    )
    replaces = models.OneToOneField(
        "self",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="replaced_by",
        help_text="Pointage d'origine remplacé après une correction approuvée.",
    )
    clock_in = models.DateTimeField(default=timezone.now)
    clock_out = models.DateTimeField(null=True, blank=True)
    work_mode = models.CharField(max_length=10, choices=WorkMode.choices)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    source = models.CharField(max_length=10, choices=Source.choices, default=Source.MANUAL)
    clock_out_source = models.CharField(
        max_length=10, choices=Source.choices, null=True, blank=True
    )
    client_ip = models.GenericIPAddressField(null=True, blank=True)
    justification = models.TextField(blank=True, default="")
    needs_review = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-clock_in"]
        indexes = [
            models.Index(fields=["user", "clock_in"], name="clock_user_clock_in_idx"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user"],
                condition=models.Q(clock_out__isnull=True) & models.Q(status="active"),
                name="clock_one_open_per_user",
            ),
            models.CheckConstraint(
                condition=models.Q(clock_out__gt=models.F("clock_in")),
                name="clock_out_after_in",
            ),
            models.CheckConstraint(
                condition=~models.Q(source="qr") | models.Q(kiosk__isnull=False),
                name="clock_qr_requires_kiosk",
            ),
            models.CheckConstraint(
                condition=~models.Q(clock_out_source="qr")
                | models.Q(clock_out_kiosk__isnull=False),
                name="clock_out_qr_requires_kiosk",
            ),
        ]

    def __str__(self):
        return f"{self.user} - {self.clock_in}"
