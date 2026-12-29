import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class Session(models.Model):
    """One signed-in device, from login to logout.

    Its id travels in the tokens (claim "sid"), so it survives the rotation
    of the refresh token. Only a device label is kept: no IP address.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="sessions"
    )
    device = models.CharField(max_length=80)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(default=timezone.now)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-last_seen_at"]
        indexes = [models.Index(fields=["user", "revoked_at"])]

    def __str__(self):
        return f"{self.device} ({self.user})"
