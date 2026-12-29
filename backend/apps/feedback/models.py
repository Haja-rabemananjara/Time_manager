import uuid

from django.conf import settings
from django.db import models

MESSAGE_MAX_LENGTH = 2000


class Feedback(models.Model):
    """A remark sent from Paramètres, read by the admins."""

    class Category(models.TextChoices):
        BUG = "bug", "Bug"
        IDEA = "idea", "Idée"
        OTHER = "other", "Autre"

    class Status(models.TextChoices):
        NEW = "new", "Nouveau"
        READ = "read", "Lu"
        DONE = "done", "Traité"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    # The remark stays when its author leaves: it is about the app, not the person.
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="feedback",
    )
    category = models.CharField(max_length=10, choices=Category.choices)
    message = models.TextField(max_length=MESSAGE_MAX_LENGTH)
    page = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.NEW)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "-created_at"])]

    def __str__(self):
        label = dict(Feedback.Category.choices).get(self.category, self.category)
        return f"{label} — {self.message[:40]}"
