import uuid

from django.conf import settings
from django.db import models


class CorrectionRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="correction_requests",
    )
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reviewed_corrections",
    )
    original_clock = models.ForeignKey(
        "clocks.Clock",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="correction_requests",
        help_text="Vide en cas d'oubli d'arrivée.",
    )
    resulting_clock = models.OneToOneField(
        "clocks.Clock",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resulting_from",
        help_text="Pointage créé par l'approbation.",
    )
    proposed_clock_in = models.DateTimeField()
    proposed_clock_out = models.DateTimeField()
    reason = models.TextField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_comment = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(reviewer__isnull=True) | ~models.Q(reviewer=models.F("requester"))
                ),
                name="correction_reviewer_not_requester",
            ),
            models.CheckConstraint(
                condition=models.Q(proposed_clock_out__gt=models.F("proposed_clock_in")),
                name="correction_proposed_out_after_in",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(status="pending", decided_at__isnull=True)
                    | (~models.Q(status="pending") & models.Q(decided_at__isnull=False))
                ),
                name="correction_decided_at_matches_status",
            ),
            models.CheckConstraint(
                condition=models.Q(resulting_clock__isnull=True) | models.Q(status="approved"),
                name="correction_resulting_clock_only_if_approved",
            ),
            models.UniqueConstraint(
                fields=["original_clock"],
                condition=models.Q(status="pending"),
                name="correction_one_pending_per_clock",
            ),
        ]

    def __str__(self):
        return f"{self.requester} - {self.status} ({self.created_at})"
