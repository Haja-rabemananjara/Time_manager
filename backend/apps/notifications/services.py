"""Notification service: the single entry point for creating notifications.

No business module ever calls Notification.objects.create() directly;
they all go through notify().
"""

import uuid

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound

from apps.notifications.catalog import render_message
from apps.notifications.emails import send_notification_email
from apps.notifications.models import Notification
from apps.notifications.push import PUSH_TYPES, send_push
from apps.users.models import UserPreferences

DEFAULT_CHANNELS = ("in_app", "email")

# Sent by e-mail whatever the person chose: they cannot sign in without the
# first one, and the others warn about a change they may not have made.
MANDATORY_EMAIL = {
    Notification.Type.ACCOUNT_CREATED,
    Notification.Type.MFA_ENABLED,
    Notification.Type.MFA_DISABLED,
    Notification.Type.MFA_RECOVERY_CODE_USED,
}


def _wants_email(user, type):
    if type in MANDATORY_EMAIL:
        return True
    preferences = UserPreferences.objects.filter(user=user).only("channel_email").first()
    return preferences is None or preferences.channel_email


def notify(user, type, payload=None, *, channels=None, dedup_key=None):
    """Create a notification for `user`. Idempotent when `dedup_key` is set.

    Returns (notification, created).

    dedup_key None  -> one-shot: a fresh uuid key, always inserts.
    dedup_key set   -> idempotent: a repeat call with the same key hits
                       the UNIQUE constraint; we catch IntegrityError and
                       return the existing row (created=False) instead of
                       sending a duplicate. Same DB-level guarantee as the
                       partial unique index on Clock.

    The atomic() block is a savepoint: in PostgreSQL an IntegrityError
    aborts the whole transaction, so we isolate the INSERT to roll back
    to the savepoint and let the caller's transaction survive.
    """
    payload = payload or {}
    channels = list(channels) if channels is not None else list(DEFAULT_CHANNELS)
    if type in PUSH_TYPES and "push" not in channels:
        channels.append("push")
    if "email" in channels and not _wants_email(user, type):
        channels.remove("email")
    title, body = render_message(type, payload)
    idempotent = dedup_key is not None
    key = dedup_key if idempotent else uuid.uuid4().hex

    try:
        with transaction.atomic():
            notification = Notification.objects.create(
                user=user,
                type=type,
                title=title,
                body=body,
                payload=payload,
                channels=channels,
                dedup_key=key,
            )
        if "email" in channels:
            transaction.on_commit(lambda: send_notification_email(notification))
        if "push" in channels:
            transaction.on_commit(lambda: send_push(notification))
        return notification, True
    except IntegrityError:
        if idempotent:
            return Notification.objects.get(dedup_key=key), False
        raise


def mark_as_read(user, notification_id):
    """Marks a notification as read. Idempotent.

    We search only within the `user`'s notifications: a
    notification belonging to another user therefore results in a 404, never a 403
    (a 403 would confirm that the ID exists).
    """
    notification = Notification.objects.filter(user=user, id=notification_id).first()
    if notification is None:
        raise NotFound("Notification introuvable.")
    if notification.read_at is None:
        notification.read_at = timezone.now()
        notification.save(update_fields=["read_at"])
    return notification


def mark_all_as_read(user):
    """Mark all unread items as read. Returns the number of items modified.

    A single SQL UPDATE (no Python loop): the `read_at IS NULL` filter
    restricts the query to unread items, ensuring that previously read
    items retain their original date.
    """
    return Notification.objects.filter(user=user, read_at__isnull=True).update(
        read_at=timezone.now()
    )
