from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.clocks.models import Clock
from apps.clocks.selectors import left_open
from apps.schedules.models import WorkMode
from apps.system.models import SystemSettings


class NoOpenClock(ValidationError):
    """Raised when a user tries to clock out without an open clock."""

    default_detail = "No open clock to close."
    default_code = "no_open_clock"


class ClockNotCorrectable(APIException):
    """Raised when a clock cannot be replaced (already replaced, still running)."""

    status_code = 409
    default_detail = "Ce pointage ne peut pas être corrigé."
    default_code = "clock_not_correctable"


def _open_clocks(user):
    """Queryset of the user's open clocks (0 or 1, guaranteed by the DB).

    'Open' = active status AND no clock_out: the exact condition of the
    partial unique index `clock_one_open_per_user` on the model.
    """
    return Clock.objects.filter(
        user=user,
        status=Clock.Status.ACTIVE,
        clock_out__isnull=True,
    )


def clock_in(user, work_mode: str | None, kiosk=None) -> tuple[Clock, bool]:
    """Opens a clock for the user. Idempotent by design.

    Returns (clock, created). A double call returns the already-open
    clock instead of raising, so a double-click or a retry is a 200.
    A kiosk proves presence on site, so it forces the office mode.
    """
    fields = {"work_mode": work_mode}
    if kiosk is not None:
        fields = {"work_mode": WorkMode.OFFICE, "source": Clock.Source.QR, "kiosk": kiosk}
    try:
        with transaction.atomic():
            clock = Clock.objects.create(user=user, **fields)
        return clock, True
    except IntegrityError:
        return _open_clocks(user).get(), False


@transaction.atomic
def mark_forgotten_clocks(now) -> list[Clock]:
    """Marks INCOMPLETE every clock left open past `incomplete_after_hours`.

    We never invent a departure time: the clock keeps no clock_out, counts
    zero hours and waits for a correction. Marking it frees the person to
    clock in again, and stops them from closing yesterday's clock today.
    """
    after_hours = SystemSettings.load().incomplete_after_hours
    marked = []
    for clock in _open_all().select_for_update().filter(clock_in__lte=now):
        if not left_open(clock.clock_in, now, after_hours):
            continue
        clock.status = Clock.Status.INCOMPLETE
        clock.needs_review = True
        clock.save(update_fields=["status", "needs_review"])
        record(
            actor=None,
            action=AuditLog.Action.CLOCK_MARKED_INCOMPLETE,
            entity_type="Clock",
            entity_id=clock.id,
            details={"user": str(clock.user_id)},
        )
        marked.append(clock)
    return marked


def _open_all():
    return Clock.objects.filter(status=Clock.Status.ACTIVE, clock_out__isnull=True)


def clock_out(user, kiosk=None) -> Clock:
    """Closes the user's open clock with the server time, and records how."""
    clock = _open_clocks(user).first()
    if clock is None:
        raise NoOpenClock()
    clock.clock_out = timezone.now()
    clock.clock_out_source = Clock.Source.QR if kiosk is not None else Clock.Source.MANUAL
    clock.clock_out_kiosk = kiosk
    clock.save(update_fields=["clock_out", "clock_out_source", "clock_out_kiosk"])
    return clock


def _assert_correctable(clock: Clock, user_id) -> None:
    if clock.user_id != user_id:
        raise PermissionDenied("Ce pointage n'est pas le vôtre.")
    if clock.status == Clock.Status.SUPERSEDED:
        raise ClockNotCorrectable("Ce pointage a déjà été corrigé.")
    if clock.status == Clock.Status.ACTIVE and clock.clock_out is None:
        raise ClockNotCorrectable("Ce pointage est encore en cours : pointez d'abord votre départ.")


def assert_correctable(*, clock_id, user_id) -> None:
    """Checks (without changing anything) that `user_id` may correct this clock."""
    clock = Clock.objects.filter(pk=clock_id).first()
    if clock is None:
        raise NotFound("Pointage introuvable.")
    _assert_correctable(clock, user_id)


@transaction.atomic
def replace_clock(
    *,
    user_id,
    clock_in,
    clock_out,
    original_clock_id=None,
    work_mode=None,
    justification="",
) -> Clock:
    """Creates the corrected clock and, if any, marks the original SUPERSEDED.

    The original keeps its times: it is never edited, only flagged. The new
    clock points to it through `replaces`. All or nothing (one transaction,
    row lock on the original).
    """
    original = None
    if original_clock_id is not None:
        original = Clock.objects.select_for_update().filter(pk=original_clock_id).first()
        if original is None:
            raise NotFound("Pointage introuvable.")
        _assert_correctable(original, user_id)
        work_mode = work_mode or original.work_mode

    if not work_mode:
        raise ValidationError({"work_mode": "Obligatoire sans pointage d'origine."})
    if work_mode not in WorkMode.values:
        raise ValidationError({"work_mode": "Mode de travail inconnu."})

    overlap = Clock.objects.filter(
        user_id=user_id,
        status=Clock.Status.ACTIVE,
        clock_in__lt=clock_out,
    ).filter(Q(clock_out__gt=clock_in) | Q(clock_out__isnull=True))
    if original is not None:
        overlap = overlap.exclude(pk=original.pk)
    if overlap.exists():
        raise ValidationError("Ces heures en chevauchent d'autres, déjà pointées.")

    new = Clock.objects.create(
        user_id=user_id,
        clock_in=clock_in,
        clock_out=clock_out,
        work_mode=work_mode,
        source=Clock.Source.MANUAL,
        justification=justification,
        replaces=original,
    )
    if original is not None:
        original.status = Clock.Status.SUPERSEDED
        original.save(update_fields=["status"])
    return new
