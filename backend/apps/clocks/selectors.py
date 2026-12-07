from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.db.models import QuerySet

from apps.clocks.models import Clock

BUSINESS_TZ = ZoneInfo("Europe/Paris")
LOCAL_TZ = BUSINESS_TZ


def period_bounds(date_from: date, date_to: date) -> tuple[datetime, datetime]:
    """Local bounds of a period: [date_from 00:00, date_to + 1 day 00:00[."""
    start = datetime.combine(date_from, time.min, tzinfo=LOCAL_TZ)
    end = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=LOCAL_TZ)
    return start, end


def get_clock_history(user, start: datetime, end: datetime) -> QuerySet[Clock]:
    """All of the user's clocks overlapping [start, end], newest first.

    Used by the paginated history endpoint. Returns every clock (open,
    incomplete, closed): the raw history must show reality, including
    the forgotten clock-outs, unlike the summary which only counts
    completed work.
    """
    return Clock.objects.filter(
        user=user,
        clock_in__gte=start,
        clock_in__lt=end,
    ).order_by("-clock_in")


def get_review_clocks(user) -> QuerySet[Clock]:
    """Clocks the user still has to fix: forgotten clock-outs.

    A clock is 'to review' when it is flagged needs_review or marked
    INCOMPLETE (set by the end-of-day job, a later ticket). This feeds
    the 'action required' banner the user sees when they come back.
    """
    return (
        Clock.objects.filter(
            user=user,
        )
        .filter(
            needs_review=True,
        )
        .order_by("-clock_in")
    )


def _completed_clocks(user, start: datetime, end: datetime) -> QuerySet[Clock]:
    """Only clocks that count toward worked hours: closed AND active.

    Open clocks (clock_out is null) and INCOMPLETE/SUPERSEDED ones are
    excluded on purpose, we never invent a departure time, so an
    unfinished clock contributes zero until it is regularised.
    """
    return Clock.objects.filter(
        user=user,
        status=Clock.Status.ACTIVE,
        clock_out__isnull=False,
        clock_in__gte=start,
        clock_in__lt=end,
    )


def split_by_local_day(local_in: datetime, local_out: datetime) -> list[tuple[date, float]]:
    """Split a worked interval into (local_day, hours) slices at midnight.

    A clock from 22:00 to 02:00 local produces two slices: 2h on day J
    (22:00 -> midnight) and 2h on day J+1 (midnight -> 02:00). Both ends
    are already in local time, so every midnight boundary is the real
    local midnight, not a UTC one.
    """
    slices: list[tuple[date, float]] = []
    cursor = local_in
    while cursor < local_out:
        day = cursor.date()
        next_midnight = datetime.combine(day + timedelta(days=1), time.min, tzinfo=cursor.tzinfo)
        slice_end = min(next_midnight, local_out)
        hours = (slice_end.timestamp() - cursor.timestamp()) / 3600
        slices.append((day, hours))
        cursor = slice_end
    return slices


def get_daily_hours(user, start: datetime, end: datetime) -> list[dict]:
    """Worked hours per LOCAL day over [start, end].
    An interval crossing midnight is split across the days it spans, so
    a night shift is counted on each calendar day it actually covers.
    """
    totals: dict[date, float] = {}
    for clock in _completed_clocks(user, start, end):
        local_in = clock.clock_in.astimezone(LOCAL_TZ)
        local_out = clock.clock_out.astimezone(LOCAL_TZ)  # pyright: ignore[reportOptionalMemberAccess]
        for day, hours in split_by_local_day(local_in, local_out):
            totals[day] = totals.get(day, 0.0) + hours

    return [{"date": day, "hours": round(totals[day], 2)} for day in sorted(totals)]


def get_summary(user, start, end):
    """Full summary for the period: per-day detail + grand total."""
    daily = get_daily_hours(user, start, end)
    total = round(sum(row["hours"] for row in daily), 2)
    return {
        "date_from": start,
        "date_to": end,
        "total_hours": total,
        "days": daily,
    }


def get_open_clock(user) -> Clock | None:
    """The user's currently open clock, or None if not clocked in.

    'Open' = active status with no clock_out, the exact condition of the
    partial unique index, so there is at most one.
    """
    return (
        Clock.objects.filter(
            user=user,
            status=Clock.Status.ACTIVE,
            clock_out__isnull=True,
        )
        .order_by("-clock_in")
        .first()
    )
