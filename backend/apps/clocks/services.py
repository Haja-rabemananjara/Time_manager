from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.clocks.models import Clock


class NoOpenClock(ValidationError):
    """Raised when a user tries to clock out without an open clock."""

    default_detail = "No open clock to close."
    default_code = "no_open_clock"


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


def clock_in(user, work_mode: str) -> tuple[Clock, bool]:
    """Opens a clock for the user. Idempotent by design.

    Returns (clock, created). A double call returns the already-open
    clock instead of raising, so a double-click or a retry is a 200.
    """
    try:
        with transaction.atomic():
            clock = Clock.objects.create(user=user, work_mode=work_mode)
        return clock, True
    except IntegrityError:
        return _open_clocks(user).get(), False


def clock_out(user) -> Clock:
    """Closes the user's open clock with the server time."""
    clock = _open_clocks(user).first()
    if clock is None:
        raise NoOpenClock()
    clock.clock_out = timezone.now()
    clock.save(update_fields=["clock_out"])
    return clock
