"""Anomalies of the last working day, for the manager of a team.

Nothing is stored: the list is read from the clocks and the planning.
"""

from datetime import date, timedelta

from django.utils import timezone

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ, left_open
from apps.reports import compliance, kpis
from apps.system.models import SystemSettings
from core.holidays import is_workday


class Kind:
    MISSING_CLOCK_OUT = "missing_clock_out"
    LATE_ARRIVAL = "late_arrival"
    LONG_DAY = "long_day"


def previous_workday(today: date) -> date:
    """The last day before today that is neither in the weekend nor a public holiday."""
    day = today - timedelta(days=1)
    while not is_workday(day):
        day -= timedelta(days=1)
    return day


def build(users, day, now=None):
    """Missing clock-outs, late arrivals and too long days of these people."""
    users = list(users)
    now = now or timezone.now()
    data = kpis.period_data(users, day, day)
    violations = compliance.find_violations_bulk(users, day, day)
    after_hours = SystemSettings.load().incomplete_after_hours

    found = []
    for user in users:
        found += _missing_clock_outs(data, user, now, after_hours)
        found += _late_arrivals(data, user)
        found += _long_days(violations[user.pk], user, day)
    return found


def _anomaly(kind, user, detail):
    return {"kind": kind, "user": user, "detail": detail}


def _clock_time(moment):
    return moment.astimezone(LOCAL_TZ).strftime("%H:%M")


def _missing_clock_outs(data, user, now, after_hours):
    """A night shift still running is not missing its departure yet."""
    return [
        _anomaly(
            Kind.MISSING_CLOCK_OUT,
            user,
            f"Arrivée à {_clock_time(clock.clock_in)}, aucun départ pointé.",
        )
        for clock in data.clocks.get(user.pk, ())
        if clock.clock_out is None
        and (clock.status == Clock.Status.INCOMPLETE or left_open(clock.clock_in, now, after_hours))
    ]


def _late_arrivals(data, user):
    tolerance = timedelta(minutes=kpis.PUNCTUALITY_WINDOW_MIN)
    return [
        _anomaly(
            Kind.LATE_ARRIVAL,
            user,
            f"Arrivée à {_clock_time(arrival)} au lieu de {_clock_time(planned)}.",
        )
        for planned, arrival in kpis._planned_and_clocked(data, user)
        if arrival - planned > tolerance
    ]


def _long_days(violations, user, day):
    """Same rule and same limit as the legal alerts."""
    return [
        _anomaly(
            Kind.LONG_DAY,
            user,
            f"{violation['measured']:g} h travaillées, limite {violation['limit']:g} h.",
        )
        for violation in violations
        if violation["rule"] == compliance.Rule.DAILY_MAX and violation["period_start"] == day
    ]
