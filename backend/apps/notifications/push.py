"""Web Push delivery. Never raises: a push failure must not break notify()."""

import json
import logging

from django.conf import settings
from django.utils import timezone
from pywebpush import WebPushException, webpush

from apps.notifications.models import Notification, PushSubscription

logger = logging.getLogger(__name__)

# Types delivered as a browser push, on top of the in-app notification:
# the ones that matter at the very moment they are sent.
PUSH_TYPES = {
    Notification.Type.COMPLIANCE_ALERT,
    Notification.Type.CLOCK_IN_REMINDER,
    Notification.Type.CLOCK_OUT_REMINDER,
    Notification.Type.LONG_SHIFT_WARNING,
    Notification.Type.INCOMPLETE_CLOCK,
}


def push_enabled() -> bool:
    return bool(settings.VAPID_PRIVATE_KEY and settings.VAPID_PUBLIC_KEY)


def send_push(notification) -> int:
    """Send `notification` to every browser of its user. Returns the number sent."""
    if not push_enabled():
        return 0

    message = json.dumps(
        {
            "title": notification.title,
            "body": notification.body,
            "url": "/accueil",
            "tag": str(notification.id),
        }
    )
    sent = 0
    for sub in PushSubscription.objects.filter(user=notification.user):
        try:
            webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh_key, "auth": sub.auth_key},
                },
                data=message,
                vapid_private_key=settings.VAPID_PRIVATE_KEY,
                vapid_claims={"sub": settings.VAPID_CLAIMS_EMAIL},
                ttl=86400,  # le service gardera le message jusqu'à 24 h
            )
        except WebPushException as exc:
            status_code = getattr(exc.response, "status_code", None)
            if status_code in (404, 410):
                # Gone: the browser unsubscribed or the subscription expired.
                sub.delete()
            else:
                logger.warning("Push failed for subscription %s: %s", sub.id, exc)
            continue
        except Exception:
            logger.exception("Unexpected push error for subscription %s", sub.id)
            continue
        sub.last_used_at = timezone.now()
        sub.save(update_fields=["last_used_at"])
        sent += 1

    if sent:
        notification.push_sent_at = timezone.now()
        notification.save(update_fields=["push_sent_at"])
    return sent
