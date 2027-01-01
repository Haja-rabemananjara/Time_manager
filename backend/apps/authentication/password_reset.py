"""Forgotten password and first password: a single-use link, sent by e-mail.

Nothing is stored. The token is signed with the secret key and depends on the
current password: once the password changes, every link already sent is dead.
"""

import logging
from threading import Thread

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as WeakPassword
from django.core.mail import EmailMultiAlternatives
from django.db import transaction
from django.template.loader import render_to_string
from rest_framework.exceptions import ValidationError

from . import invitation_token
from .sessions import close_others

logger = logging.getLogger(__name__)


class InvalidLink(ValidationError):
    """Wrong, expired or already used: the answer never says which."""

    default_detail = "Ce lien n'est plus valable. Demandez-en un nouveau."
    default_code = "invalid_link"


def send_reset_link(email: str) -> None:
    """Sends the link if an active account has this address, else does nothing.

    The caller answers the same thing in both cases: nobody can use this
    route to find out who has an account.
    """
    user = get_user_model().objects.filter(email__iexact=email, is_active=True).first()
    if user is None:
        return
    token = default_token_generator.make_token(user)
    _send(
        user,
        "Choisissez un nouveau mot de passe",
        "password_reset",
        {
            # After the "#": a browser never sends that part to a server, so
            # the token stays out of the access logs.
            "link": f"{settings.FRONTEND_URL}/nouveau-mot-de-passe#{user.pk}.{token}",
            "minutes": settings.PASSWORD_RESET_TIMEOUT // 60,
        },
    )


def send_invitation(user) -> None:
    """Invites a new person to sign in with Microsoft or to create a password.

    Sent apart from the notifications: they are stored, and a link that opens
    an account must not be.
    """
    token = invitation_token.make_token(user)
    context = {
        "link": f"{settings.FRONTEND_URL}/nouveau-mot-de-passe?invitation=1#{user.pk}.{token}",
        "login_url": f"{settings.FRONTEND_URL}/connexion",
        "hours": settings.INVITATION_TIMEOUT // 3600,
    }
    _deliver(_message(user, "Bienvenue sur PrimeBank", "invitation", context))


def reset_password(uid, token: str, new_password: str) -> None:
    """Sets the new password and signs out every device."""
    with transaction.atomic():
        # Locked: the same link used twice at once works only the first time.
        user = get_user_model().objects.select_for_update().filter(pk=uid, is_active=True).first()
        if user is None or not _opens(user, token):
            raise InvalidLink
        try:
            validate_password(new_password, user)
        except WeakPassword as error:
            raise ValidationError({"new_password": error.messages})
        user.set_password(new_password)
        user.save(update_fields=["password"])
        close_others(user, keep=None)
    _send(
        user,
        "Votre mot de passe a été modifié",
        "base",
        {
            "body": (
                "Le mot de passe de votre compte vient de changer et tous vos appareils "
                "ont été déconnectés. Si ce changement ne vient pas de vous, prévenez "
                "un administrateur."
            )
        },
    )


def _opens(user, token: str) -> bool:
    """Whether this link, of either kind, lets this person choose a password."""
    return default_token_generator.check_token(user, token) or invitation_token.check_token(
        user, token
    )


def _message(user, title: str, template: str, context: dict) -> EmailMultiAlternatives:
    context = {"title": title, **context}
    message = EmailMultiAlternatives(
        subject=title, body=render_to_string(f"emails/{template}.txt", context), to=[user.email]
    )
    message.attach_alternative(render_to_string(f"emails/{template}.html", context), "text/html")
    return message


def _send(user, title: str, template: str, context: dict) -> None:
    """Sends in the background.

    Waiting for the mail server would make the answer slower for a real
    account, and tell who has one.
    """
    Thread(target=_deliver, args=(_message(user, title, template, context),)).start()


def _deliver(message) -> None:
    try:
        message.send()
    except Exception:
        logger.exception("Échec d'envoi d'un e-mail de mot de passe")
