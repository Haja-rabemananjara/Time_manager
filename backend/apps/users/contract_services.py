from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.users.models import User, WorkContract


class ContractDateError(Exception):
    pass


def contract_on(user, day):
    """Contract in effect for use on date 'day', or None."""
    return (
        WorkContract.objects.filter(user=user, start_date__lte=day)
        .exclude(end_date__lt=day)
        .order_by("-start_date")
        .first()
    )


@transaction.atomic
def start_contract(*, actor, user, start_date, weekly_hours):
    """Opens a new contract; the current contract is closed the previous day."""
    User.objects.select_for_update().get(pk=user.pk)
    latest = WorkContract.objects.filter(user=user).order_by("-start_date").first()
    if latest is not None:
        if start_date < timezone.localdate():
            raise ContractDateError("Un changement de contrat ne peut pas commencer dans le passé.")
        if start_date <= latest.start_date:
            raise ContractDateError("Le nouveau contrat doit commencer après le contrat actuel.")
        if latest.end_date is None:
            latest.end_date = start_date - timedelta(days=1)
            latest.save(update_fields=["end_date"])
        elif start_date <= latest.end_date:
            raise ContractDateError("Le nouveau contrat chevauche le contrat précédent.")
    contract = WorkContract.objects.create(
        user=user, start_date=start_date, weekly_hours=weekly_hours
    )
    record(
        actor=actor,
        action=AuditLog.Action.USER_UPDATED,
        entity_type="WorkContract",
        entity_id=contract.id,
        details={
            "user": str(user.id),
            "weekly_hours": str(weekly_hours),
            "start_date": start_date.isoformat(),
        },
    )
    return contract
