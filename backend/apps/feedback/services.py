from apps.feedback.models import Feedback
from apps.notifications.models import Notification
from apps.notifications.services import notify
from apps.users.models import User

EXCERPT_LENGTH = 80


def excerpt(message: str) -> str:
    """The start of the message, on one line, cut on a word."""
    flat = " ".join(message.split())
    if len(flat) <= EXCERPT_LENGTH:
        return flat
    return flat[:EXCERPT_LENGTH].rsplit(" ", 1)[0] + "…"


def tell_admins(feedback: Feedback) -> None:
    """Each active admin finds the new remark in the bell, never by e-mail."""
    author = feedback.author
    payload = {
        "category": feedback.get_category_display(),
        "author_name": f"{author.first_name} {author.last_name}".strip()
        if author
        else "Un utilisateur",
        "excerpt": excerpt(feedback.message),
    }
    admins = User.objects.filter(role=User.Role.ADMIN, is_active=True)
    if author:
        admins = admins.exclude(pk=author.pk)
    for admin in admins:
        notify(
            admin,
            Notification.Type.FEEDBACK_RECEIVED,
            payload,
            channels=["in_app"],
            dedup_key=f"feedback_received:{feedback.id}:{admin.id}",
        )
