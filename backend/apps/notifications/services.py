"""Notification service: the single entry point for creating notifications.

No business module ever calls Notification.objects.create() directly;
they all go through notify().
"""

import uuid

from django.db import IntegrityError, transaction

from apps.notifications.catalog import render_message
from apps.notifications.models import Notification

DEFAULT_CHANNELS = ("in_app", "email")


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
        return notification, True
    except IntegrityError:
        if idempotent:
            return Notification.objects.get(dedup_key=key), False
        raise
