"""Labour law alerts, French law by default.

The thresholds come from the company settings (system app), within the
ranges the law allows. Violations are computed from the clocks and never
stored: the manager report and the check_compliance command call the same
find_violations. Only the notifications that were sent are kept.
"""

from collections import defaultdict
from datetime import date, datetime, time, timedelta
from itertools import pairwise

from django.db import transaction

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ, split_by_local_day
from apps.notifications import services as notifications
from apps.notifications.models import Notification
from apps.system.selectors import legal_limits
from apps.users.models import User

# The law averages the weekly hours over 12 weeks: a definition, not a setting.
AVERAGE_WEEKS = 12


class Rule:
    DAILY_MAX = "daily_max_exceeded"
    WEEKLY_MAX = "weekly_max_exceeded"
    WEEKLY_AVERAGE = "weekly_average_exceeded"
    DAILY_REST = "daily_rest_too_short"
    WEEKLY_REST = "weekly_rest_too_short"


LABELS = {
    Rule.DAILY_MAX: "plus de {limit} h travaillées dans la journée",
    Rule.WEEKLY_MAX: "plus de {limit} h travaillées dans la semaine",
    Rule.WEEKLY_AVERAGE: f"plus de {{limit}} h en moyenne sur {AVERAGE_WEEKS} semaines",
    Rule.DAILY_REST: "moins de {limit} h de repos entre deux journées",
    Rule.WEEKLY_REST: "moins de {limit} h de repos consécutif dans la semaine",
}


def label(violation):
    """What was broken, with the threshold in force when it was measured."""
    return LABELS[violation["rule"]].format(limit=f"{violation['limit']:g}")


def _monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def _local(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=LOCAL_TZ)


def _hours(delta: timedelta) -> float:
    return round(delta.total_seconds() / 3600, 2)


def _violation(rule, start, end, measured, limit):
    return {
        "rule": rule,
        "period_start": start,
        "period_end": end,
        "measured": measured,
        "limit": float(limit),
    }


def find_violations(user, date_from, date_to, limits=None):
    """Violations of user over [date_from, date_to], bounds included."""
    return find_violations_bulk([user], date_from, date_to, limits).get(user.pk, [])


def find_violations_bulk(users, date_from, date_to, limits=None):
    """Same rule for a whole group, in two queries.

    One more person costs no extra query: the thresholds are read once, the
    clocks of the rolling window are loaded once, then grouped in memory.
    A caller looping over many calls passes the limits it already read.
    """
    users = list(users)
    limits = limits or legal_limits()
    daily, clocks = _window_data(users, date_from, date_to)
    return {
        user.pk: _violations_of(
            daily.get(user.pk, {}), clocks.get(user.pk, []), date_from, date_to, limits
        )
        for user in users
    }


def _window_data(users, date_from, date_to):
    """Closed clocks of the rolling window, and hours per local day.

    Both reads find_violations used to do hit the same rows, so one query
    covers them.
    """
    window_start = _monday(date_from) - timedelta(weeks=AVERAGE_WEEKS - 1)
    window_end = _monday(date_to) + timedelta(weeks=2)
    clocks = defaultdict(list)
    totals = defaultdict(dict)
    rows = Clock.objects.filter(
        user_id__in=[user.pk for user in users],
        status=Clock.Status.ACTIVE,
        clock_out__isnull=False,
        clock_in__gte=_local(window_start),
        clock_in__lt=_local(window_end),
    ).order_by("clock_in")
    for clock in rows:
        clocks[clock.user_id].append(clock)
        by_day = totals[clock.user_id]
        local_in = clock.clock_in.astimezone(LOCAL_TZ)
        assert clock.clock_out is not None
        local_out = clock.clock_out.astimezone(LOCAL_TZ)
        for day, hours in split_by_local_day(local_in, local_out):
            by_day[day] = by_day.get(day, 0.0) + hours
    daily = {
        user_id: {day: round(hours, 2) for day, hours in by_day.items()}
        for user_id, by_day in totals.items()
    }
    return daily, dict(clocks)


def _violations_of(daily, clocks, date_from, date_to, limits):
    """Rules applied to the data already loaded for one person.

    Weekly rules cover the weeks (Monday to Sunday) touching the period.
    Average and weekly rest are only checked for weeks ending inside it.
    """
    violations = []
    day = date_from
    while day <= date_to:
        if daily.get(day, 0) > limits.daily_max:
            violations.append(_violation(Rule.DAILY_MAX, day, day, daily[day], limits.daily_max))
        day += timedelta(days=1)

    week = _monday(date_from)
    while week <= date_to:
        sunday = week + timedelta(days=6)
        total = round(sum(daily.get(week + timedelta(days=n), 0) for n in range(7)), 2)
        if total > limits.weekly_max:
            violations.append(_violation(Rule.WEEKLY_MAX, week, sunday, total, limits.weekly_max))
        if date_from <= sunday <= date_to:
            violations += _weekly_checks(daily, clocks, week, limits)
        week += timedelta(weeks=1)

    violations += _daily_rest(clocks, date_from, date_to, limits)
    return sorted(violations, key=lambda v: (v["period_start"], v["rule"]))


def _weekly_checks(daily, clocks, week, limits):
    sunday = week + timedelta(days=6)
    found = []
    first_week = week - timedelta(weeks=AVERAGE_WEEKS - 1)
    total = sum(daily.get(first_week + timedelta(days=n), 0) for n in range(7 * AVERAGE_WEEKS))
    average = round(total / AVERAGE_WEEKS, 2)
    if average > limits.weekly_average_max:
        found.append(
            _violation(Rule.WEEKLY_AVERAGE, first_week, sunday, average, limits.weekly_average_max)
        )

    start, end = _local(week), _local(week + timedelta(weeks=1))
    if any(start <= clock.clock_in < end for clock in clocks):
        longest = _longest_rest_touching(clocks, start, end)
        if longest < limits.weekly_rest:
            found.append(_violation(Rule.WEEKLY_REST, week, sunday, longest, limits.weekly_rest))
    return found


def _longest_rest_touching(clocks, start, end):
    """Longest rest, meaning gap between two clocks, touching [start, end[."""
    longest = 0.0
    for previous, current in pairwise(clocks):
        if previous.clock_out < end and current.clock_in > start:
            longest = max(longest, _hours(current.clock_in - previous.clock_out))
    # Before the first clock and after the last one, the rest has no end.
    if clocks[0].clock_in > start or clocks[-1].clock_out < end:
        return float("inf")
    return longest


def _daily_rest(clocks, date_from, date_to, limits):
    """Rest between the end of a day and the start of the next worked day."""
    days = {}
    for clock in clocks:
        day = clock.clock_in.astimezone(LOCAL_TZ).date()
        first_in, last_out = days.get(day, (clock.clock_in, clock.clock_out))
        days[day] = (min(first_in, clock.clock_in), max(last_out, clock.clock_out))
    found = []
    ordered = sorted(days.items())
    for (_, (_, previous_out)), (day, (first_in, _)) in pairwise(ordered):
        rest = _hours(first_in - previous_out)
        if date_from <= day <= date_to and rest < limits.daily_rest:
            found.append(_violation(Rule.DAILY_REST, day, day, rest, limits.daily_rest))
    return found


def recipients(user):
    """The employee and the managers of their current teams."""
    managers = User.objects.filter(
        managed_teams__memberships__user=user,
        managed_teams__memberships__left_at__isnull=True,
        is_active=True,
    ).exclude(pk=user.pk)
    return [user, *managers.distinct()]


@transaction.atomic
def notify(user, violation):
    """One notification per recipient; running the command twice adds none."""
    created = 0
    broken = label(violation)
    name = f"{user.first_name} {user.last_name}".strip() or user.email
    period = violation["period_start"].isoformat()
    if violation["period_end"] != violation["period_start"]:
        period += f" au {violation['period_end'].isoformat()}"
    payload = {
        "detail": (
            f"{broken} pour {name} ({period}) : {violation['measured']} h mesurées "
            f"pour une limite de {violation['limit']:g} h"
        ),
        "rule": violation["rule"],
        "user": str(user.id),
        "period_start": violation["period_start"].isoformat(),
        "period_end": violation["period_end"].isoformat(),
        "measured": violation["measured"],
        "limit": violation["limit"],
    }
    for recipient in recipients(user):
        _, was_created = notifications.notify(
            recipient,
            Notification.Type.COMPLIANCE_ALERT,
            payload,
            dedup_key=f"compliance:{violation['rule']}:{user.id}:{period}:{recipient.id}",
        )
        created += was_created
    return created
