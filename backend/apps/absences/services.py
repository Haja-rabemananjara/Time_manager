from django.db import transaction

from apps.absences.models import Absence
from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.users.models import User


class AbsenceOverlapError(Exception):
    pass


def _check_overlap(absence):
    overlapping = Absence.objects.filter(
        user=absence.user,
        start_date__lte=absence.end_date,
        end_date__gte=absence.start_date,
    ).exclude(pk=absence.pk)
    if overlapping.exists():
        raise AbsenceOverlapError


def _audit(*, actor, absence, change):
    """What changed and when: the type (the reason) is never recorded."""
    record(
        actor=actor,
        action=AuditLog.Action.ABSENCE_CHANGED,
        entity_type="Absence",
        entity_id=absence.id,
        details={
            "user": str(absence.user_id),
            "change": change,
            "start_date": absence.start_date.isoformat(),
            "end_date": absence.end_date.isoformat(),
        },
    )


@transaction.atomic
def create_absence(*, actor, **fields):
    absence = Absence(created_by=actor, **fields)
    User.objects.select_for_update().get(pk=absence.user_id)
    _check_overlap(absence)
    absence.save()
    _audit(actor=actor, absence=absence, change="created")
    return absence


@transaction.atomic
def update_absence(*, absence, actor, **changes):
    for field, value in changes.items():
        setattr(absence, field, value)
    User.objects.select_for_update().get(pk=absence.user_id)
    _check_overlap(absence)
    absence.save()
    _audit(actor=actor, absence=absence, change="updated")
    return absence


@transaction.atomic
def delete_absence(*, absence, actor):
    _audit(actor=actor, absence=absence, change="deleted")
    absence.delete()
