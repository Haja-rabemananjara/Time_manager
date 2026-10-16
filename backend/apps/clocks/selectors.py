from datetime import date, datetime
from zoneinfo import ZoneInfo

from django.db.models import QuerySet

from apps.clocks.models import Clock

BUSINESS_TZ = ZoneInfo("Europe/Paris")
LOCAL_TZ = BUSINESS_TZ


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


def get_daily_hours(user, start: datetime, end: datetime) -> list[dict]:
    """Worked hours per LOCAL day over [start, end].

    Returns [{"date": date, "hours": float}, ...], sorted by date,
    only for days that have at least one completed clock.
    """
    totals: dict[date, float] = {}
    for clock in _completed_clocks(user, start, end):
        local_in = clock.clock_in.astimezone(LOCAL_TZ)
        day = local_in.date()
        hours = (clock.clock_out - clock.clock_in).total_seconds() / 3600  # pyright: ignore[reportOptionalOperand]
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
