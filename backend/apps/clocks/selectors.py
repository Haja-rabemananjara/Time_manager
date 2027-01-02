from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.db.models import Q, QuerySet
from django.utils import timezone

from apps.absences.selectors import absences_on
from apps.clocks.models import Clock
from apps.schedules.selectors import slots_on

BUSINESS_TZ = ZoneInfo("Europe/Paris")
LOCAL_TZ = BUSINESS_TZ


def left_open(clock_in: datetime, now: datetime, after_hours: int) -> bool:
    """A clock started on a previous day and open for `after_hours` or more.

    A night shift started at 22:00 is not forgotten at midnight: it has to
    run past the limit too.
    """
    started_on = clock_in.astimezone(BUSINESS_TZ).date()
    today = now.astimezone(BUSINESS_TZ).date()
    return started_on < today and now - clock_in >= timedelta(hours=after_hours)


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
    INCOMPLETE (set by mark_forgotten_clocks). This feeds the notice the
    person sees on the home page. A replaced clock keeps its flag, but an
    approved correction already fixed it.
    """
    return (
        Clock.objects.filter(user=user, needs_review=True)
        .exclude(status=Clock.Status.SUPERSEDED)
        .order_by("-clock_in")
    )


def incomplete_clocks(until: date) -> QuerySet[Clock]:
    """Forgotten clock-outs up to `until`, included, that no approval replaced."""
    _, end = period_bounds(until, until)
    return Clock.objects.filter(
        status=Clock.Status.INCOMPLETE, clock_in__lt=end, user__is_active=True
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


# How far back a clock left open or incomplete still shows as forgotten.
FORGOTTEN_LOOKBACK_DAYS = 7
# Slot types during which nobody is expected to clock in.
OFF_SLOT_TYPES = ("leave", "sick")


def _hour(moment) -> str:
    """9h05, the way the app writes a time of day."""
    return f"{moment.hour}h{moment.minute:02d}"


def _is_forgotten(clock, start_of_day) -> bool:
    """A clock of a previous day never closed, or flagged and not fixed."""
    if clock.clock_in >= start_of_day:
        return False
    left_open = clock.status == Clock.Status.ACTIVE and clock.clock_out is None
    return left_open or clock.status == Clock.Status.INCOMPLETE or clock.needs_review


def _is_off(user_id, absences, slots) -> bool:
    """On leave: a recorded absence, or a day planned without any work."""
    return user_id in absences or (
        bool(slots) and all(slot.type in OFF_SLOT_TYPES for slot in slots)
    )


def is_off_today(user) -> bool:
    """Whether the person clocks in on a day off: allowed, but worth a word."""
    today = timezone.now().astimezone(LOCAL_TZ).date()
    slots = slots_on([user.pk], today).get(user.pk, [])
    return _is_off(user.pk, absences_on([user.pk], today), slots)


def presence(users, now=None) -> list[dict]:
    """Where each person stands today, from clocks, slots and absences.

    Three queries whatever the number of people. The first rule that applies
    wins: absent, forgotten clock, clocked in (office or remote), late to clock
    in, then idle. Someone at work on a day off is not absent. Each row has a
    short label anyone may read and a detail for the person and those who manage
    them.
    """
    now = (now or timezone.now()).astimezone(LOCAL_TZ)
    today = now.date()
    start_of_day, _ = period_bounds(today, today)
    since, _ = period_bounds(today - timedelta(days=FORGOTTEN_LOOKBACK_DAYS), today)
    ids = [user.pk for user in users]

    clocks: dict = {}
    for clock in (
        Clock.objects.filter(user_id__in=ids)
        .filter(Q(clock_in__gte=since) | Q(status=Clock.Status.ACTIVE, clock_out__isnull=True))
        .exclude(status=Clock.Status.SUPERSEDED)
        .order_by("clock_in")
    ):
        clocks.setdefault(clock.user_id, []).append(clock)
    slots = slots_on(ids, today)
    absences = absences_on(ids, today)

    rows = []
    for user in users:
        own_clocks = clocks.get(user.pk, [])
        own_slots = slots.get(user.pk, [])
        forgotten = [clock for clock in own_clocks if _is_forgotten(clock, start_of_day)]
        today_clocks = [clock for clock in own_clocks if clock.clock_in >= start_of_day]
        work = [slot for slot in own_slots if slot.type not in OFF_SLOT_TYPES]
        working = any(
            clock.status == Clock.Status.ACTIVE and clock.clock_out is None
            for clock in today_clocks
        )
        if _is_off(user.pk, absences, own_slots) and not working:
            row = ("absent", "Absent", "Absent aujourd'hui")
        elif forgotten:
            day = forgotten[-1].clock_in.astimezone(LOCAL_TZ)
            row = ("forgotten", "Oubli de pointage", f"Oubli de pointage le {day:%d/%m}")
        elif today_clocks:
            first = today_clocks[0]
            arrival = _hour(first.clock_in.astimezone(LOCAL_TZ))
            if first.work_mode == "remote":
                row = ("remote", "En télétravail", f"Pointé en télétravail à {arrival}")
            else:
                row = ("office", "Au bureau", f"Pointé au bureau à {arrival}")
        elif work and work[0].planned_start <= now.time():
            planned = _hour(work[0].planned_start)
            row = ("missing", "Pas encore pointé", f"Pas pointé, prévu à {planned}")
        elif work:
            row = ("idle", "Pas encore arrivé", f"Prévu à {_hour(work[0].planned_start)}")
        else:
            row = ("idle", "Rien de prévu", "Rien de prévu aujourd'hui")
        status, label, detail = row
        rows.append({"user": user, "status": status, "label": label, "detail": detail})
    return rows
