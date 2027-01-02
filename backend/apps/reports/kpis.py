"""Global report indicators (TM-37).

Each KPI has two forms. The bulk form reads a PeriodData, holding the
clocks, schedules and contracts of a whole group, and returns a value for
one user. The single form keeps the (user, start, end) signature and builds
its own PeriodData. None means not enough data over the period.

Adding a KPI: one bulk function, one wrapper, one line in KPI_REGISTRY.
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from django.db.models import Q
from django.utils import timezone

from apps.absences.models import Absence
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ, period_bounds, split_by_local_day
from apps.schedules.models import Schedule
from apps.users.models import WorkContract
from core.holidays import holiday_name, is_workday

PUNCTUALITY_WINDOW_MIN = 10
WORKDAYS_PER_WEEK = 5
NON_WORKING_TYPES = (Schedule.Type.LEAVE, Schedule.Type.SICK)


def _percent(part, total):
    return None if total == 0 else round(100 * part / total, 1)


def _today():
    return timezone.now().astimezone(LOCAL_TZ).date()


@dataclass(frozen=True)
class PeriodData:
    """What the KPI need about a group over one period, fetched in four queries."""

    start: date
    end: date
    today: date
    clocks: dict
    schedules: dict
    days_off: dict
    contracts: dict


def period_data(users, start, end, today=None) -> PeriodData:
    """The four queries every KPI reads from, indexed by user.

    One round trip per table whatever the group size, so global_report does
    not grow with the team. A recorded absence is an authorised one, so its
    days leave the hours owed; an unexplained gap has no record at all and
    stays visible.
    """
    ids = [user.pk for user in users]
    lo, hi = period_bounds(start, end)

    clocks = defaultdict(list)
    for clock in (
        Clock.objects.filter(user_id__in=ids, clock_in__gte=lo, clock_in__lt=hi)
        .exclude(status=Clock.Status.SUPERSEDED)
        .order_by("clock_in")
    ):
        clocks[clock.user_id].append(clock)

    schedules = defaultdict(list)
    days_off = defaultdict(set)
    for schedule in Schedule.objects.filter(user_id__in=ids, date__range=(start, end)).order_by(
        "date", "planned_start"
    ):
        if schedule.type == Schedule.Type.WORK and holiday_name(schedule.date) is None:
            schedules[schedule.user_id].append(schedule)
        elif schedule.type in NON_WORKING_TYPES:
            days_off[schedule.user_id].add(schedule.date)

    for absence in Absence.objects.filter(
        user_id__in=ids, start_date__lte=end, end_date__gte=start
    ):
        day = max(absence.start_date, start)
        last = min(absence.end_date, end)
        while day <= last:
            days_off[absence.user_id].add(day)
            day += timedelta(days=1)

    contracts = defaultdict(list)
    for contract in (
        WorkContract.objects.filter(user_id__in=ids, start_date__lte=end)
        .filter(Q(end_date__isnull=True) | Q(end_date__gte=start))
        .order_by("start_date")
    ):
        contracts[contract.user_id].append(contract)

    return PeriodData(
        start=start,
        end=end,
        today=today or _today(),
        clocks=dict(clocks),
        schedules=dict(schedules),
        days_off=dict(days_off),
        contracts=dict(contracts),
    )


def _planned_interval(schedule):
    return (
        datetime.combine(schedule.date, schedule.planned_start, tzinfo=LOCAL_TZ),
        datetime.combine(schedule.date, schedule.planned_end, tzinfo=LOCAL_TZ),
    )


def _first_arrivals(data, user):
    """Earliest local clock-in of each day."""
    first_arrival = {}
    for clock in data.clocks.get(user.pk, ()):
        local_in = clock.clock_in.astimezone(LOCAL_TZ)
        day = local_in.date()
        if day not in first_arrival or local_in < first_arrival[day]:
            first_arrival[day] = local_in
    return first_arrival


def _planned_and_clocked(data, user):
    """One (planned start, first arrival) pair per day both planned and clocked.

    A day with no clock is a completeness problem, not a punctuality one, so
    it never reaches this list.
    """
    first_arrival = _first_arrivals(data, user)
    pairs = []
    seen_days = set()
    for schedule in data.schedules.get(user.pk, ()):
        arrival = first_arrival.get(schedule.date)
        if arrival is None or schedule.date in seen_days:
            continue
        seen_days.add(schedule.date)
        planned_start, _ = _planned_interval(schedule)
        pairs.append((planned_start, arrival))
    return pairs


def _offsets(data, user):
    """Minutes between the first arrival and the planned start. Negative = early."""
    return [
        round((arrival - planned_start).total_seconds() / 60)
        for planned_start, arrival in _planned_and_clocked(data, user)
    ]


def _punctuality(data, user):
    """Share of the days that are not late: arriving early is never a fault."""
    days = len(_offsets(data, user))
    return _percent(days - late_count(data, user), days)


def _expected_slots(data, user):
    """Planned work slots the person had to honour: days over, absences left out."""
    days_off = data.days_off.get(user.pk, set())
    return [
        schedule
        for schedule in data.schedules.get(user.pk, ())
        if schedule.date < data.today and schedule.date not in days_off
    ]


def _completeness(data, user):
    """The denominator is the planned days, not the days that happen to have a clock."""
    planned_days = {schedule.date for schedule in _expected_slots(data, user)}
    if not planned_days:
        return None

    complete_by_day = {}
    for clock in data.clocks.get(user.pk, ()):
        day = clock.clock_in.astimezone(LOCAL_TZ).date()
        if day not in planned_days:
            continue
        is_complete = clock.clock_out is not None and clock.status == Clock.Status.ACTIVE
        complete_by_day[day] = complete_by_day.get(day, True) and is_complete

    for day in planned_days - complete_by_day.keys():
        complete_by_day[day] = False

    return _percent(sum(complete_by_day.values()), len(complete_by_day))


def daily_hours(data, user):
    """Hours worked per local day inside the period, rounded day by day.

    A night shift pays its hours to each day it covers, and what spills past
    the last day of the period belongs to the next one.
    """
    totals = {}
    for clock in data.clocks.get(user.pk, ()):
        if clock.status != Clock.Status.ACTIVE or clock.clock_out is None:
            continue
        local_in = clock.clock_in.astimezone(LOCAL_TZ)
        local_out = clock.clock_out.astimezone(LOCAL_TZ)
        for day, hours in split_by_local_day(local_in, local_out):
            totals[day] = totals.get(day, 0.0) + hours
    return {
        day: round(hours, 2)
        for day, hours in sorted(totals.items())
        if data.start <= day <= data.end
    }


def _worked_hours(data, user):
    return round(sum(daily_hours(data, user).values()), 2)


def _contract_hours(data, user):
    """Hours owed so far: elapsed workdays of the period, minus approved time off.

    A day that has not happened owes nothing, and neither does the day in
    progress. Same cut-off as _completeness. Without it, a balance read on
    Wednesday counts Thursday and Friday as missing hours.
    """
    contracts = data.contracts.get(user.pk, ())
    if not contracts:
        return None
    days_off = data.days_off.get(user.pk, set())
    due = 0.0
    day = data.start
    while day <= data.end:
        if day < data.today and is_workday(day) and day not in days_off:
            for contract in contracts:
                if contract.start_date <= day and (
                    contract.end_date is None or day <= contract.end_date
                ):
                    due += float(contract.weekly_hours) / WORKDAYS_PER_WEEK
                    break
        day += timedelta(days=1)
    return due


def _hours_balance(data, user):
    """Worked minus owed. None while nothing is owed nor worked: on 2 January,
    or over a weekend, "0 h" would read as a result and draw a trend."""
    due = _contract_hours(data, user)
    if due is None:
        return None
    worked = _worked_hours(data, user)
    if due == 0 and worked == 0:
        return None
    return round(worked - due, 1)


def _clocks_by_day(clocks):
    """Closed clocks indexed by every local day they span."""
    index = defaultdict(list)
    for clock in clocks:
        if clock.status != Clock.Status.ACTIVE or clock.clock_out is None:
            continue
        local_in = clock.clock_in.astimezone(LOCAL_TZ)
        local_out = clock.clock_out.astimezone(LOCAL_TZ)
        for day, _ in split_by_local_day(local_in, local_out):
            index[day].append(clock)
    return index


def _planning_compliance(data, user):
    """% of planned hours actually worked inside the planned slot."""
    intervals = [_planned_interval(schedule) for schedule in _expected_slots(data, user)]
    planned = sum((end_at - start_at).total_seconds() for start_at, end_at in intervals)
    if planned == 0:
        return None

    by_day = _clocks_by_day(data.clocks.get(user.pk, ()))
    inside = 0.0
    for start_at, end_at in intervals:
        for clock in by_day.get(start_at.date(), ()):
            overlap = min(end_at, clock.clock_out) - max(start_at, clock.clock_in)
            if overlap > timedelta(0):
                inside += overlap.total_seconds()
    return min(_percent(inside, planned), 100.0)


def late_count(data, user):
    """Days where the first arrival comes after the planned start plus the tolerance."""
    return sum(offset > PUNCTUALITY_WINDOW_MIN for offset in _offsets(data, user))


def punctuality_rate(user, start, end):
    """% of planned days where the first arrival lands within 10 min of the start."""
    return _punctuality(period_data([user], start, end), user)


def completeness_rate(user, start, end, today=None):
    """% of planned work days with both a clock-in and a clock-out."""
    return _completeness(period_data([user], start, end, today), user)


def hours_balance(user, start, end):
    """Hours actually worked minus hours owed by contract, in hours."""
    return _hours_balance(period_data([user], start, end), user)


def planning_compliance(user, start, end):
    """% of planned hours actually worked inside the planned slot."""
    return _planning_compliance(period_data([user], start, end), user)


KPI_REGISTRY = {
    "punctuality": {
        "fn": punctuality_rate,
        "bulk": _punctuality,
        "label": "Taux de ponctualité",
        "unit": "%",
    },
    "completeness": {
        "fn": completeness_rate,
        "bulk": _completeness,
        "label": "Complétude pointages",
        "unit": "%",
    },
    "hours_balance": {
        "fn": hours_balance,
        "bulk": _hours_balance,
        "label": "Balance heures",
        "unit": "h",
    },
    "planning_compliance": {
        "fn": planning_compliance,
        "bulk": _planning_compliance,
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


COMPARISONS = ("previous", "year", "custom")


def _year_before(day):
    """Same date one year earlier; 29 February becomes the 28th."""
    try:
        return day.replace(year=day.year - 1)
    except ValueError:
        return day.replace(year=day.year - 1, day=28)


def comparison_period(start, end, compare="previous"):
    """Bounds the KPIs are compared with.

    "previous": the period of the same length just before. "year": the same
    dates one year earlier, so a partial month is compared with the same days.
    "custom" has no rule: its bounds come with the request.
    """
    if compare == "year":
        return _year_before(start), _year_before(end)
    previous_end = start - timedelta(days=1)
    return previous_end - (end - start), previous_end


def global_report(users, start, end, compare="previous", bounds=None):
    """KPI list for one or several employees.

    A team value is the average over the members that have data. Each KPI
    also carries its value over the compared period and the trend between both.
    `bounds` gives that period directly, as a custom comparison does.
    """
    users = list(users)
    previous_start, previous_end = bounds or comparison_period(start, end, compare)
    today = _today()
    current = period_data(users, start, end, today)
    earlier = period_data(users, previous_start, previous_end, today)

    kpis = []
    for key, kpi in KPI_REGISTRY.items():
        value = _mean(kpi["bulk"](current, user) for user in users)
        previous = _mean(kpi["bulk"](earlier, user) for user in users)
        kpis.append(
            {
                "key": key,
                "label": kpi["label"],
                "value": value,
                "unit": kpi["unit"],
                "previous": previous,
                "trend": _trend(value, previous),
            }
        )
    return kpis


def _next_month(day):
    return (day.replace(day=28) + timedelta(days=4)).replace(day=1)


def monthly_history(users, start, end):
    """Each KPI month by month over [start, end], cut to the bounds at both ends.

    One PeriodData per month: twelve months cost twelve times the queries of
    one period, never one call per person.
    """
    users = list(users)
    today = _today()
    rows = []
    month = start.replace(day=1)
    while month <= end:
        first = max(month, start)
        last = min(_next_month(month) - timedelta(days=1), end)
        data = period_data(users, first, last, today)
        rows.append(
            {
                "month": month,
                "date_from": first,
                "date_to": last,
                # Without a single clock, a month has nothing to show: the
                # hours owed alone would draw a false negative balance.
                "has_data": any(data.clocks.values()),
                "kpis": [
                    {
                        "key": key,
                        "label": kpi["label"],
                        "unit": kpi["unit"],
                        "value": _mean(kpi["bulk"](data, user) for user in users),
                    }
                    for key, kpi in KPI_REGISTRY.items()
                ],
            }
        )
        month = _next_month(month)
    return rows


ARRIVAL_BUCKET_MIN = 5
ARRIVAL_RANGE_MIN = 30


def arrivals_histogram(users, start, end):
    """Arrivals grouped by 5-minute gap to the planned start, clamped to ±30 min."""
    users = list(users)
    data = period_data(users, start, end)
    offsets = [offset for user in users for offset in _offsets(data, user)]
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
