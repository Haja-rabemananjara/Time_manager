from django.db import transaction
from django.db.models import Q

from apps.audit.models import AuditLog
from apps.schedules.models import Schedule, ScheduleTemplate
from apps.users.models import User


class ScheduleOverlapError(Exception):
    pass


def _lock_user(user):
    # Deux créations simultanées pour le même employé passent l'une après l'autre.
    User.objects.select_for_update().get(pk=user.pk)


def _audit(*, actor, obj, change):
    AuditLog.objects.create(
        actor=actor,
        action=AuditLog.Action.SCHEDULE_CHANGED,
        entity_type=type(obj).__name__,
        entity_id=obj.id,
        details={"user": str(obj.user_id), "change": change},
    )


def _check_schedule_overlap(schedule):
    overlapping = Schedule.objects.filter(
        user=schedule.user,
        date=schedule.date,
        planned_start__lt=schedule.planned_end,
        planned_end__gt=schedule.planned_start,
    ).exclude(pk=schedule.pk)
    if overlapping.exists():
        raise ScheduleOverlapError


def _check_template_overlap(template):
    overlapping = ScheduleTemplate.objects.filter(
        user=template.user,
        weekday=template.weekday,
        start_time__lt=template.end_time,
        end_time__gt=template.start_time,
    ).filter(Q(valid_to__isnull=True) | Q(valid_to__gte=template.valid_from))
    if template.valid_to is not None:
        overlapping = overlapping.filter(valid_from__lte=template.valid_to)
    if overlapping.exclude(pk=template.pk).exists():
        raise ScheduleOverlapError


_CHECKS = {
    Schedule: _check_schedule_overlap,
    ScheduleTemplate: _check_template_overlap,
}


@transaction.atomic
def create_slot(*, model, actor, **fields):
    slot = model(created_by=actor, **fields)
    _lock_user(slot.user)
    _CHECKS[model](slot)
    slot.save()
    _audit(actor=actor, obj=slot, change="created")
    return slot


@transaction.atomic
def update_slot(*, slot, actor, **changes):
    for field, value in changes.items():
        setattr(slot, field, value)
    _lock_user(slot.user)
    _CHECKS[type(slot)](slot)
    slot.save()
    _audit(actor=actor, obj=slot, change="updated")
    return slot


@transaction.atomic
def delete_slot(*, slot, actor):
    _audit(actor=actor, obj=slot, change="deleted")
    slot.delete()
