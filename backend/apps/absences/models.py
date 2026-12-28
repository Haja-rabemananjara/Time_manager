import uuid

from django.conf import settings
from django.db import models


class Absence(models.Model):
    class Type(models.TextChoices):
        PAID_LEAVE = "paid_leave", "Congés payés"
        RTT = "rtt", "RTT"
        SICK = "sick", "Arrêt maladie ou accident du travail"
        FAMILY = "family", "Congé familial"
        UNPAID = "unpaid", "Congé sans solde"
        OTHER = "other", "Autre"

    # Motifs liés à la santé ou à la vie familiale : cachés au manager (RGPD).
    SENSITIVE_TYPES = frozenset({Type.SICK, Type.FAMILY})

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="absences",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_absences",
    )
    type = models.CharField(max_length=15, choices=Type.choices)
    start_date = models.DateField()
    end_date = models.DateField(help_text="Dernier jour d'absence, inclus.")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-start_date"]
        indexes = [
            models.Index(fields=["user", "start_date"], name="absence_user_start_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(end_date__gte=models.F("start_date")),
                name="absence_end_after_start",
            ),
        ]

    def __str__(self):
        return f"{self.user} - {self.type} du {self.start_date} au {self.end_date}"


class LeaveRequest(models.Model):
    """What an employee asks for. Once approved, it becomes an Absence."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    # Un arrêt maladie se déclare, il ne se demande pas.
    REQUESTABLE_TYPES = tuple(
        choice for choice in Absence.Type.choices if choice[0] != Absence.Type.SICK
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="leave_requests",
    )
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reviewed_leave_requests",
    )
    absence = models.OneToOneField(
        Absence,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="leave_request",
        help_text="Absence créée par l'approbation.",
    )
    type = models.CharField(max_length=15, choices=REQUESTABLE_TYPES)
    start_date = models.DateField()
    end_date = models.DateField(help_text="Dernier jour d'absence, inclus.")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_comment = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["requester", "status"], name="leave_requester_status_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(end_date__gte=models.F("start_date")),
                name="leave_end_after_start",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(reviewer__isnull=True) | ~models.Q(reviewer=models.F("requester"))
                ),
                name="leave_reviewer_not_requester",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(status="pending", decided_at__isnull=True)
                    | (~models.Q(status="pending") & models.Q(decided_at__isnull=False))
                ),
                name="leave_decided_at_matches_status",
            ),
        ]

    def __str__(self):
        return f"{self.requester} - {self.status} du {self.start_date} au {self.end_date}"
