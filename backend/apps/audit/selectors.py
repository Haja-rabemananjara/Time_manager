from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db.models import QuerySet

from apps.audit.models import AuditLog
from apps.corrections.models import CorrectionRequest
from apps.teams.models import Team
from apps.users.models import User

BUSINESS_TZ = ZoneInfo("Europe/Paris")


def get_audit_logs(
    date_from: date | None = None,
    date_to: date | None = None,
    actor: UUID | None = None,
    action: str | None = None,
) -> QuerySet[AuditLog]:
    """Audit lines matching the filters, newest first.

    Dates are local days (Europe/Paris), both inclusive. A missing
    filter is simply not applied.
    """
    logs = AuditLog.objects.select_related("actor").order_by("-occurred_at", "-id")
    if date_from:
        start = datetime.combine(date_from, time.min, tzinfo=BUSINESS_TZ)
        logs = logs.filter(occurred_at__gte=start)
    if date_to:
        end = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=BUSINESS_TZ)
        logs = logs.filter(occurred_at__lt=end)
    if actor:
        logs = logs.filter(actor_id=actor)
    if action:
        logs = logs.filter(action=action)
    return logs


def _ids_in(log):
    """Identifiers a line refers to: its target and the UUIDs in its details."""
    values = [log.entity_id, *log.details.values()]
    ids = set()
    for value in values:
        try:
            ids.add(str(UUID(str(value))))
        except ValueError:
            continue
    return ids


def display_name(user) -> str:
    """Full name, or the email once the account has lost its names."""
    return f"{user.first_name} {user.last_name}".strip() or user.email


def names_for(logs) -> dict[str, str]:
    """Names of the people and teams the lines refer to, by identifier.

    Two queries whatever the number of lines. An identifier that is neither
    a person nor a team (a clock, a deleted object) is simply absent.
    """
    ids = set().union(*(_ids_in(log) for log in logs))
    if not ids:
        return {}
    names = {str(team.id): team.name for team in Team.objects.filter(id__in=ids)}
    for user in User.objects.filter(id__in=ids):
        names[str(user.id)] = display_name(user)
    return names


def explanations_for(logs) -> dict[str, dict[str, str]]:
    """Why each correction line was written, read from the request itself.

    One query whatever the number of lines.
    """
    ids = [log.entity_id for log in logs if log.entity_type == "CorrectionRequest"]
    if not ids:
        return {}
    return {
        str(pk): {"reason": reason, "comment": comment}
        for pk, reason, comment in CorrectionRequest.objects.filter(id__in=ids).values_list(
            "id", "reason", "decision_comment"
        )
    }
