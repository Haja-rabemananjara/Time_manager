import datetime
from zoneinfo import ZoneInfo
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.notifications.models import Notification
from apps.notifications.services import notify
from apps.schedules.models import Schedule, ScheduleTemplate, WorkMode
from apps.system.selectors import remote_max_days_per_week
from apps.teams.services import managers_of
from apps.users.models import User
from core.holidays import holiday_name

BUSINESS_TZ = ZoneInfo("Europe/Paris")


class ScheduleOverlapError(Exception):
    pass


class RemoteDecisionError(Exception):
    """Raised when a remote request cannot be decided."""


class RemoteRequestError(Exception):
    """Raised when a remote request cannot be made or withdrawn."""


DECIDABLE_STATUSES = (Schedule.RemoteStatus.PENDING,)


def _lock_user(user):
    User.objects.select_for_update().get(pk=user.pk)


def _audit(*, actor, obj, change):
    record(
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


def _check_remote_date(day):
    """A remote day is asked for a coming working day, today included."""
    if day < timezone.localdate(timezone=BUSINESS_TZ):
        raise RemoteRequestError("Le télétravail se demande pour aujourd'hui ou un jour à venir.")
    if day.weekday() >= 5:
        raise RemoteRequestError("Le télétravail ne se demande pas pour un week-end.")
    if holiday := holiday_name(day):
        raise RemoteRequestError(f"Ce jour est férié : {holiday}.")

    
def _check_remote_quota(schedule):
    """Without anyone to decide, the rule decides: the on-site days come first.

    Counts the other remote days of the same week, pending or approved.
    """
    limit = remote_max_days_per_week()
    if limit is None:
        return
    monday = schedule.date - datetime.timedelta(days=schedule.date.weekday())
    days = set(
        Schedule.objects.filter(
            user=schedule.user,
            date__range=(monday, monday + datetime.timedelta(days=6)),
            work_mode=WorkMode.REMOTE,
        )
        .exclude(remote_status=Schedule.RemoteStatus.REJECTED)
        .exclude(pk=schedule.pk)
        .values_list("date", flat=True)
    )
    days.add(schedule.date)
    if len(days) > limit:
        raise RemoteRequestError(
            f"Au moins {5 - limit} jours sur site sont obligatoires chaque semaine : "
            f"vous avez déjà {limit} jours de télétravail cette semaine."
        )


def _settle_remote_request(schedule):
    """Notifies the deciders, or approves outright when there is nobody to ask.

    A request only makes sense if someone can rule on it. A manager has no
    one above them, so their remote day is approved at once, as long as the
    on-site days of the week are kept.
    """
    _check_remote_date(schedule.date)
    managers = list(managers_of(schedule.user_id))
    if not managers:
        _check_remote_quota(schedule)
        schedule.remote_status = Schedule.RemoteStatus.APPROVED
        schedule.save(update_fields=["remote_status"])
        return
    for manager in managers:
        notify(
            manager,
            Notification.Type.REMOTE_REQUESTED,
            {
                "employee_name": f"{schedule.user.first_name} {schedule.user.last_name}".strip(),
                "date": schedule.date.isoformat(),
            },
            dedup_key=f"remote_requested:{schedule.id}:{manager.id}",
        )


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
    if getattr(slot, "remote_status", "") == Schedule.RemoteStatus.PENDING:
        _settle_remote_request(slot)
    return slot


def _is_third_party(actor, *owner_ids):
    """True unless the actor is the owner of the slot (before and after)."""
    return set(owner_ids) != {actor.pk}


@transaction.atomic
def update_slot(*, slot, actor, **changes):
    previous_owner_id = slot.user_id
    for field, value in changes.items():
        setattr(slot, field, value)
    # Back at the office, there is no remote request left to track.
    if isinstance(slot, Schedule) and slot.work_mode != WorkMode.REMOTE:
        slot.remote_status = ""
        slot.remote_requested_at = None
    _lock_user(slot.user)
    _CHECKS[type(slot)](slot)
    slot.save()
    if _is_third_party(actor, previous_owner_id, slot.user_id):
        _audit(actor=actor, obj=slot, change="updated")
    return slot


@transaction.atomic
def delete_slot(*, slot, actor):
    if _is_third_party(actor, slot.user_id):
        _audit(actor=actor, obj=slot, change="deleted")
    slot.delete()


@transaction.atomic
def decide_remote(*, schedule, actor, status):
    """Approve or reject a remote-work request.

    The decider is the manager of the requester's team: nobody decides on
    their own slot, and a manager's own remote day needs no approval.
    """
    if schedule.work_mode != WorkMode.REMOTE:
        raise RemoteDecisionError("Ce créneau n'est pas en télétravail.")
    if schedule.remote_status not in DECIDABLE_STATUSES:
        raise RemoteDecisionError("Cette demande a déjà été traitée.")

    schedule.remote_status = status
    schedule.save(update_fields=["remote_status"])

    _audit(actor=actor, obj=schedule, change=f"remote_{status}")
    notify(
        schedule.user,
        Notification.Type.REMOTE_DECIDED,
        {"date": schedule.date.isoformat(), "decision": status},
        dedup_key=f"remote_decided:{schedule.id}",
    )
    return schedule


@transaction.atomic
def request_remote(*, schedule, actor):
    """Turns one of the actor's own office days into a remote request.

    The day keeps its hours. Until a manager decides, it stays pending.
    """
    if schedule.user_id != actor.pk:
        raise RemoteRequestError("Vous ne pouvez demander le télétravail que pour vous-même.")
    if schedule.type != Schedule.Type.WORK or schedule.work_mode != WorkMode.OFFICE:
        raise RemoteRequestError("Seul un jour de travail au bureau peut passer en télétravail.")
    schedule.work_mode = WorkMode.REMOTE
    schedule.remote_status = Schedule.RemoteStatus.PENDING
    schedule.remote_requested_at = timezone.now()
    schedule.save(update_fields=["work_mode", "remote_status", "remote_requested_at"])
    _settle_remote_request(schedule)
    return schedule


@transaction.atomic
def cancel_remote_request(*, schedule, actor):
    """Withdraws a pending remote request of the actor.

    A day the person asked for from scratch disappears; a day planned by
    someone else goes back to the office, as it was before the request.
    Returns None when the slot was deleted.
    """
    if schedule.user_id != actor.pk:
        raise RemoteRequestError("Vous ne pouvez annuler que vos propres demandes.")
    if schedule.remote_status != Schedule.RemoteStatus.PENDING:
        raise RemoteRequestError("Seule une demande en attente peut être annulée.")
    if schedule.created_by_id == actor.pk:
        schedule.delete()
        return None
    schedule.work_mode = WorkMode.OFFICE
    schedule.remote_status = ""
    schedule.remote_requested_at = None
    schedule.save(update_fields=["work_mode", "remote_status", "remote_requested_at"])
    return schedule
