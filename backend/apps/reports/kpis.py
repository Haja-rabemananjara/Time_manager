"""Global report indicators (TM-37).

Each KPI is a pure function ``(user, start, end) -> float | None``: it reads
the database and writes nothing. ``start`` and ``end`` are local dates,
both included. ``None`` means there isn't enough data over the period, and
the front shows a dash.

Adding a KPI = one function here + one line in KPI_REGISTRY. Neither the
database nor the front needs to change.
"""

from datetime import datetime, timedelta

from django.db.models import Q
from django.utils import timezone

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports.selectors import _period_bounds, employee_hours
from apps.schedules.models import Schedule
from apps.users.models import WorkContract

PUNCTUALITY_WINDOW_MIN = 10
WORKDAYS_PER_WEEK = 5
NON_WORKING_TYPES = (Schedule.Type.LEAVE, Schedule.Type.SICK)


def _percent(part, total):
    return None if total == 0 else round(100 * part / total, 1)


def _clocks(user, start, end):
    """Clocks over the period, minus the ones a correction replaced."""
    lo, hi = _period_bounds(start, end)
    return Clock.objects.filter(user=user, clock_in__gte=lo, clock_in__lt=hi).exclude(
        status=Clock.Status.SUPERSEDED
    )


def _work_schedules(user, start, end):
    return Schedule.objects.filter(
        user=user, date__range=(start, end), type=Schedule.Type.WORK
    ).order_by("date", "planned_start")


def _days_off(user, start, end):
    """Days with approved leave or sick time, which no KPI holds against the user."""
    return set(
        Schedule.objects.filter(
            user=user, date__range=(start, end), type__in=NON_WORKING_TYPES
        ).values_list("date", flat=True)
    )


def _planned_interval(schedule):
    return (
        datetime.combine(schedule.date, schedule.planned_start, tzinfo=LOCAL_TZ),
        datetime.combine(schedule.date, schedule.planned_end, tzinfo=LOCAL_TZ),
    )


def _first_arrivals(user, start, end):
    """Earliest local clock-in of each day."""
    first_arrival = {}
    for clock in _clocks(user, start, end):
        local_in = clock.clock_in.astimezone(LOCAL_TZ)
        day = local_in.date()
        if day not in first_arrival or local_in < first_arrival[day]:
            first_arrival[day] = local_in
    return first_arrival


def arrival_offsets(user, start, end):
    """Minutes between the first arrival and the planned start, per planned and clocked day.

    Negative = early. Same days as the punctuality KPI.
    """
    first_arrival = _first_arrivals(user, start, end)
    offsets = []
    seen_days = set()
    for schedule in _work_schedules(user, start, end):
        arrival = first_arrival.get(schedule.date)
        if arrival is None or schedule.date in seen_days:
            continue
        seen_days.add(schedule.date)
        planned_start, _ = _planned_interval(schedule)
        offsets.append(round((arrival - planned_start).total_seconds() / 60))
    return offsets


def late_arrivals(user, start, end):
    """Days where the first arrival comes after the planned start plus the tolerance."""
    return sum(offset > PUNCTUALITY_WINDOW_MIN for offset in arrival_offsets(user, start, end))


def punctuality_rate(user, start, end):
    """% of planned days where the first arrival lands within 10 min of the start.

    Only days both planned and clocked count: a day with no clock at all is
    a completeness problem, not a punctuality one.
    """
    first_arrival = _first_arrivals(user, start, end)

    window = timedelta(minutes=PUNCTUALITY_WINDOW_MIN)
    on_time = counted = 0
    seen_days = set()
    for schedule in _work_schedules(user, start, end):
        arrival = first_arrival.get(schedule.date)
        if arrival is None or schedule.date in seen_days:
            continue
        seen_days.add(schedule.date)
        counted += 1
        planned_start, _ = _planned_interval(schedule)
        if abs(arrival - planned_start) <= window:
            on_time += 1
    return _percent(on_time, counted)


def completeness_rate(user, start, end, today=None):
    """% of planned work days with both a clock-in and a clock-out.

    The denominator is the planned days, not the days that happen to have a
    clock: a day someone forgot entirely counts as incomplete instead of
    disappearing from the ratio.
    """
    if today is None:
        today = timezone.now().astimezone(LOCAL_TZ).date()

    days_off = _days_off(user, start, end)
    planned_days = {
        schedule.date
        for schedule in _work_schedules(user, start, end)
        if schedule.date < today and schedule.date not in days_off
    }
    if not planned_days:
        return None

    complete_by_day = {}
    for clock in _clocks(user, start, end):
        day = clock.clock_in.astimezone(LOCAL_TZ).date()
        if day not in planned_days:
            continue
        is_complete = clock.clock_out is not None and clock.status == Clock.Status.ACTIVE
        complete_by_day[day] = complete_by_day.get(day, True) and is_complete

    for day in planned_days - complete_by_day.keys():
        complete_by_day[day] = False

    return _percent(sum(complete_by_day.values()), len(complete_by_day))


def _contract_hours(user, start, end):
    """Hours owed over the period, Monday to Friday, minus approved time off.

    None when no contract covers the period.
    """
    contracts = list(
        WorkContract.objects.filter(user=user, start_date__lte=end)
        .filter(Q(end_date__isnull=True) | Q(end_date__gte=start))
        .order_by("start_date")
    )
    if not contracts:
        return None
    days_off = _days_off(user, start, end)
    due = 0.0
    day = start
    while day <= end:
        if day.weekday() < WORKDAYS_PER_WEEK and day not in days_off:
            for contract in contracts:
                if contract.start_date <= day and (
                    contract.end_date is None or day <= contract.end_date
                ):
                    due += float(contract.weekly_hours) / WORKDAYS_PER_WEEK
                    break
        day += timedelta(days=1)
    return due


def hours_balance(user, start, end):
    """Hours actually worked minus hours owed by contract, in hours."""
    due = _contract_hours(user, start, end)
    if due is None:
        return None
    worked = employee_hours(user, start, end)["total_hours"]
    return round(worked - due, 1)


def planning_compliance(user, start, end):
    """% of planned hours actually worked inside the planned slot."""
    schedules = list(_work_schedules(user, start, end))
    intervals = [_planned_interval(schedule) for schedule in schedules]
    planned = sum((end_at - start_at).total_seconds() for start_at, end_at in intervals)
    if planned == 0:
        return None

    clocks = list(
        _clocks(user, start, end).filter(status=Clock.Status.ACTIVE, clock_out__isnull=False)
    )
    inside = 0.0
    for start_at, end_at in intervals:
        for clock in clocks:
            overlap = min(end_at, clock.clock_out) - max(start_at, clock.clock_in)
            if overlap > timedelta(0):
                inside += overlap.total_seconds()
    return min(_percent(inside, planned), 100.0)


KPI_REGISTRY = {
    "punctuality": {"fn": punctuality_rate, "label": "Taux de ponctualité", "unit": "%"},
    "completeness": {"fn": completeness_rate, "label": "Complétude pointages", "unit": "%"},
    "hours_balance": {"fn": hours_balance, "label": "Balance heures", "unit": "h"},
    "planning_compliance": {
        "fn": planning_compliance,
        "label": "Respect du planning",
        "unit": "%",
    },
}

TREND_THRESHOLD = 0.5


def _mean(values):
    known = [value for value in values if value is not None]
    return round(sum(known) / len(known), 1) if known else None


def _trend(current, previous):
    if current is None or previous is None:
        return "flat"
    if current - previous > TREND_THRESHOLD:
        return "up"
    if previous - current > TREND_THRESHOLD:
        return "down"
    return "flat"


def global_report(users, start, end):
    """KPI list for one or several employees.

    A team value is the average over the members that have data. The trend
    compares with the previous period of the same length.
    """
    users = list(users)
    previous_end = start - timedelta(days=1)
    previous_start = previous_end - (end - start)
    kpis = []
    for key, kpi in KPI_REGISTRY.items():
        value = _mean(kpi["fn"](user, start, end) for user in users)
        previous = _mean(kpi["fn"](user, previous_start, previous_end) for user in users)
        kpis.append(
            {
                "key": key,
                "label": kpi["label"],
                "value": value,
                "unit": kpi["unit"],
                "trend": _trend(value, previous),
            }
        )
    return kpis


ARRIVAL_BUCKET_MIN = 5
ARRIVAL_RANGE_MIN = 30


def arrivals_histogram(users, start, end):
    """Arrivals grouped by 5-minute gap to the planned start, clamped to ±30 min."""
    offsets = [offset for user in users for offset in arrival_offsets(user, start, end)]
    counts = {
        bucket: 0 for bucket in range(-ARRIVAL_RANGE_MIN, ARRIVAL_RANGE_MIN + 1, ARRIVAL_BUCKET_MIN)
    }
    for offset in offsets:
        clamped = max(-ARRIVAL_RANGE_MIN, min(ARRIVAL_RANGE_MIN, offset))
        counts[clamped // ARRIVAL_BUCKET_MIN * ARRIVAL_BUCKET_MIN] += 1
    return {
        "tolerance": PUNCTUALITY_WINDOW_MIN,
        "total": len(offsets),
        "late": sum(1 for offset in offsets if offset > PUNCTUALITY_WINDOW_MIN),
        "buckets": [{"offset": bucket, "count": count} for bucket, count in counts.items()],
    }
