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
