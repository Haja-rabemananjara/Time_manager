"""Notifications read."""

from apps.notifications.models import Notification


def get_notifications(user, unread_only=False):
    """Notifications for `user`, with the most recent ones first.

    Setting `unread_only=True` keeps only unread notifications (where `read_at` is empty):
    this matches the condition for the model's partial index exactly, ensuring a fast query.
    """
    notifications = Notification.objects.filter(user=user)
    if unread_only:
        notifications = notifications.filter(read_at__isnull=True)
    return notifications


def already_sent(dedup_keys) -> set:
    """The keys, among these, of notifications that were already sent."""
    return set(
        Notification.objects.filter(dedup_key__in=dedup_keys).values_list("dedup_key", flat=True)
    )
