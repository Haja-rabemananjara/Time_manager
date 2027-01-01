"""Message catalog: maps each notification type to its in-app wording.

Kept separate from services.py on purpose (same spirit as KPI_REGISTRY):
adding or rewording a type is a one-line edit here, the service logic
never changes.
"""

from apps.notifications.models import Notification

Type = Notification.Type

MESSAGES = {
    Type.ACCOUNT_CREATED: {
        "title": "Bienvenue sur PrimeBank",
        "body": (
            "Votre compte a été créé. Connectez-vous avec votre compte Microsoft, "
            "ou avec le mot de passe qui vous a été communiqué."
        ),
    },
    Type.CLOCK_IN_REMINDER: {
        "title": "Pensez à pointer votre arrivée",
        "body": "Votre journée commence à {start}.",
    },
    Type.CLOCK_OUT_REMINDER: {
        "title": "Pensez à pointer votre départ",
        "body": "Votre journée se termine à {end}.",
    },
    Type.LONG_SHIFT_WARNING: {
        "title": "Votre journée est déjà longue",
        "body": (
            "Vous êtes pointé(e) depuis {start}, soit {duration}. "
            "Pensez à faire une pause ou à pointer votre départ."
        ),
    },
    Type.INCOMPLETE_CLOCK: {
        "title": "Départ non pointé",
        "body": (
            "Votre pointage du {date}, commencé à {start}, est resté ouvert. "
            "Déclarez votre heure de départ dans « Mes pointages »."
        ),
    },
    Type.CLOCK_NEEDS_REVIEW: {
        "title": "Pointage à régulariser",
        "body": (
            "{employee_name} n'a pas pointé son départ le {date} "
            "(arrivée à {start}). Son heure de départ est à corriger."
        ),
    },
    Type.MISSING_SETUP: {
        "title": "Votre compte n'est pas complet",
        "body": (
            "Vous avez pointé le {date} {missing}. Vos heures sont bien enregistrées, "
            "mais elles ne peuvent pas être contrôlées. Prévenez les RH."
        ),
    },
    Type.SETUP_NEEDS_REVIEW: {
        "title": "Compte à compléter",
        "body": (
            "{employee_name} a pointé le {date} {missing}. "
            "Complétez son équipe et son volume horaire."
        ),
    },
    Type.CORRECTION_SUBMITTED: {
        "title": "Nouvelle demande de correction",
        "body": "{employee_name} demande à corriger son pointage du {date}.",
    },
    Type.CORRECTION_DECIDED: {
        "title": "Votre demande de correction a été traitée",
        "body": "Votre demande du {date} a été {decision}.",
    },
    Type.CORRECTIONS_REMINDER: {
        "title": "Corrections à valider avant la clôture",
        "body": "{waiting} votre décision pour la période jusqu'au {until}.",
    },
    Type.COMPLIANCE_ALERT: {
        "title": "Alerte de conformité",
        "body": "Dépassement détecté : {detail}.",
    },
    Type.ROLE_CHANGED: {
        "title": "Votre rôle a changé",
        "body": "Votre rôle est désormais : {role}.",
    },
    Type.TEAM_CHANGED: {
        "title": "Changement d'équipe",
        "body": "Vous avez été rattaché(e) à l'équipe {team_name}.",
    },
    Type.REMOTE_REQUESTED: {
        "title": "Nouvelle demande de télétravail",
        "body": "{employee_name} demande à télétravailler le {date}.",
    },
    Type.LEAVE_REQUESTED: {
        "title": "Nouvelle demande de congé",
        "body": "{employee_name} demande un congé {period}.",
    },
    Type.LEAVE_DECIDED: {
        "title": "Votre demande de congé a été traitée",
        "body": "Votre demande de congé {period} a été {decision}.",
    },
    Type.FEEDBACK_RECEIVED: {
        "title": "Nouvel avis : {category}",
        "body": "{author_name} a écrit : « {excerpt} »",
    },
    Type.REMOTE_DECIDED: {
        "title": "Votre demande de télétravail a été traitée",
        "body": "Votre demande pour le {date} a été {decision}.",
    },
    Type.MFA_ENABLED: {
        "title": "Double authentification activée",
        "body": (
            "Votre compte demande désormais un code de votre application "
            "d'authentification à chaque connexion par mot de passe."
        ),
    },
    Type.MFA_DISABLED: {
        "title": "Double authentification désactivée",
        "body": (
            "La double authentification de votre compte vient d'être désactivée. "
            "Si ce n'est pas vous, changez votre mot de passe et prévenez un administrateur."
        ),
    },
    Type.MFA_RECOVERY_CODE_USED: {
        "title": "Code de secours utilisé",
        "body": (
            "Un code de secours vient de servir à vous connecter. Il vous en reste {left}. "
            "Si ce n'est pas vous, changez votre mot de passe et prévenez un administrateur."
        ),
    },
}

DECISION_LABELS = {
    "approved": "approuvée",
    "rejected": "refusée",
}


def render_message(type, payload: dict) -> tuple[str, str]:
    """Render (title, body) for a notification type from its payload.

    A missing catalog entry or a missing payload key is a developer
    error, not a user error: we raise a clear ValueError so it surfaces
    in tests, never a silent empty notification.
    """
    template = MESSAGES.get(type)
    if template is None:
        raise ValueError(f"No message catalog entry for notification type '{type}'.")
    context = {**payload}
    if "decision" in context:
        context["decision"] = DECISION_LABELS.get(context["decision"], context["decision"])
    try:
        title = template["title"].format(**context)
        body = template["body"].format(**context)
    except KeyError as exc:
        raise ValueError(f"Missing payload key {exc} for notification type '{type}'.") from exc
    # Optional for every type: the reason a person gave, quoted as written.
    if comment := str(payload.get("comment") or "").strip():
        body = f"{body} Motif : « {comment} »"
    return title, body
