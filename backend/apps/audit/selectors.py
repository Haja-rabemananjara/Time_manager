from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db.models import QuerySet

from apps.audit.models import AuditLog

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
