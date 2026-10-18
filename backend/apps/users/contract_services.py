from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.users.models import User, WorkContract


class ContractDateError(Exception):
    pass


def contract_on(user, day):
    """Contrat en vigueur pour user à la date day, ou None."""
    return (
        WorkContract.objects.filter(user=user, start_date__lte=day)
        .exclude(end_date__lt=day)
        .first()
    )


@transaction.atomic
def start_contract(*, actor, user, start_date, weekly_hours):
    """Ouvre un nouveau contrat ; le contrat en cours est fermé la veille."""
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
    AuditLog.objects.create(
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
