"""
Rendering and sending of notification emails.

Separate from services.py: while notify() determines WHAT to notify, this module
handles HOW the email is constructed and sent.
"""

import logging

from django.core.mail import EmailMultiAlternatives
from django.template import TemplateDoesNotExist
from django.template.loader import render_to_string
from django.utils import timezone

logger = logging.getLogger(__name__)


def _render(notification, extension):
    """Returns the template for the type, or the generic one if it does not exist."""
    context = {
        "title": notification.title,
        "body": notification.body,
        **notification.payload,
    }
    try:
        return render_to_string(f"emails/{notification.type}.{extension}", context)
    except TemplateDoesNotExist:
        return render_to_string(f"emails/base.{extension}", context)


def send_notification_email(notification):
    """Sends the email notification and sets the `email_sent_at` timestamp.

    An SMTP failure is logged but never propagated: the business action
    that triggered the notification must not fail simply because the
    mail server is unavailable.
    """
    recipient = notification.user.email
    if not recipient:
        return

    message = EmailMultiAlternatives(
        subject=notification.title,
        body=_render(notification, "txt"),
        to=[recipient],
    )
    message.attach_alternative(_render(notification, "html"), "text/html")

    try:
        message.send()
    except Exception:
        logger.exception("Échec d'envoi de l'e-mail de notification %s", notification.id)
        return

    notification.email_sent_at = timezone.now()
    notification.save(update_fields=["email_sent_at"])
