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
