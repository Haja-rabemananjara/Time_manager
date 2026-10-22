"""Alertes de conformité au droit du travail (hypothèse : droit français).

Les dépassements sont calculés à partir des pointages, jamais stockés :
le rapport manager et la commande check_compliance appellent la même
fonction find_violations. Seules les notifications envoyées restent en base.
"""

from datetime import date, datetime, time, timedelta
from itertools import pairwise

from django.db import transaction

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ, get_daily_hours
from apps.notifications.models import Channel, Notification
from apps.users.models import User

DAILY_MAX_HOURS = 10
WEEKLY_MAX_HOURS = 48
AVERAGE_WEEKS = 12
AVERAGE_MAX_HOURS = 44
DAILY_REST_HOURS = 11
WEEKLY_REST_HOURS = 35


class Rule:
    DAILY_MAX = "daily_max_exceeded"
    WEEKLY_MAX = "weekly_max_exceeded"
    WEEKLY_AVERAGE = "weekly_average_exceeded"
    DAILY_REST = "daily_rest_too_short"
    WEEKLY_REST = "weekly_rest_too_short"


LABELS = {
    Rule.DAILY_MAX: "plus de 10 h travaillées dans la journée",
    Rule.WEEKLY_MAX: "plus de 48 h travaillées dans la semaine",
    Rule.WEEKLY_AVERAGE: "plus de 44 h en moyenne sur 12 semaines",
    Rule.DAILY_REST: "moins de 11 h de repos entre deux journées",
    Rule.WEEKLY_REST: "moins de 35 h de repos consécutif dans la semaine",
}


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


def find_violations(user, date_from, date_to):
    """Dépassements de user sur [date_from, date_to], bornes incluses.

    Les règles hebdomadaires portent sur les semaines (du lundi au dimanche)
    qui touchent la période ; moyenne et repos hebdomadaire ne sont évalués
    que pour les semaines terminées dans la période.
    """
    window_start = _monday(date_from) - timedelta(weeks=AVERAGE_WEEKS - 1)
    window_end = _monday(date_to) + timedelta(weeks=2)
    daily = {
        row["date"]: row["hours"]
        for row in get_daily_hours(user, _local(window_start), _local(window_end))
    }
    clocks = list(
        Clock.objects.filter(
            user=user,
            status=Clock.Status.ACTIVE,
            clock_out__isnull=False,
            clock_in__gte=_local(window_start),
            clock_in__lt=_local(window_end),
        ).order_by("clock_in")
    )

    violations = []
    day = date_from
    while day <= date_to:
        if daily.get(day, 0) > DAILY_MAX_HOURS:
            violations.append(_violation(Rule.DAILY_MAX, day, day, daily[day], DAILY_MAX_HOURS))
        day += timedelta(days=1)

    week = _monday(date_from)
    while week <= date_to:
        sunday = week + timedelta(days=6)
        total = round(sum(daily.get(week + timedelta(days=n), 0) for n in range(7)), 2)
        if total > WEEKLY_MAX_HOURS:
            violations.append(_violation(Rule.WEEKLY_MAX, week, sunday, total, WEEKLY_MAX_HOURS))
        if date_from <= sunday <= date_to:
            violations += _weekly_checks(daily, clocks, week)
        week += timedelta(weeks=1)

    violations += _daily_rest(clocks, date_from, date_to)
    return sorted(violations, key=lambda v: (v["period_start"], v["rule"]))


def _weekly_checks(daily, clocks, week):
    sunday = week + timedelta(days=6)
    found = []
    first_week = week - timedelta(weeks=AVERAGE_WEEKS - 1)
    total = sum(daily.get(first_week + timedelta(days=n), 0) for n in range(7 * AVERAGE_WEEKS))
    average = round(total / AVERAGE_WEEKS, 2)
    if average > AVERAGE_MAX_HOURS:
        found.append(
            _violation(Rule.WEEKLY_AVERAGE, first_week, sunday, average, AVERAGE_MAX_HOURS)
        )

    start, end = _local(week), _local(week + timedelta(weeks=1))
    if any(start <= clock.clock_in < end for clock in clocks):
        longest = _longest_rest_touching(clocks, start, end)
        if longest < WEEKLY_REST_HOURS:
            found.append(_violation(Rule.WEEKLY_REST, week, sunday, longest, WEEKLY_REST_HOURS))
    return found


def _longest_rest_touching(clocks, start, end):
    """Plus long repos (écart entre deux pointages) qui touche [start, end[."""
    longest = 0.0
    for previous, current in pairwise(clocks):
        if previous.clock_out < end and current.clock_in > start:
            longest = max(longest, _hours(current.clock_in - previous.clock_out))
    # Avant le premier et après le dernier pointage connu : repos sans fin.
    if clocks[0].clock_in > start or clocks[-1].clock_out < end:
        return float("inf")
    return longest


def _daily_rest(clocks, date_from, date_to):
    """Repos entre la fin d'une journée et le début de la journée travaillée suivante."""
    days = {}
    for clock in clocks:
        day = clock.clock_in.astimezone(LOCAL_TZ).date()
        first_in, last_out = days.get(day, (clock.clock_in, clock.clock_out))
        days[day] = (min(first_in, clock.clock_in), max(last_out, clock.clock_out))
    found = []
    ordered = sorted(days.items())
    for (_, (_, previous_out)), (day, (first_in, _)) in pairwise(ordered):
        rest = _hours(first_in - previous_out)
        if date_from <= day <= date_to and rest < DAILY_REST_HOURS:
            found.append(_violation(Rule.DAILY_REST, day, day, rest, DAILY_REST_HOURS))
    return found


def recipients(user):
    """L'employé et les managers de ses équipes actuelles."""
    managers = User.objects.filter(
        managed_teams__memberships__user=user,
        managed_teams__memberships__left_at__isnull=True,
        is_active=True,
    ).exclude(pk=user.pk)
    return [user, *managers.distinct()]


@transaction.atomic
def notify(user, violation):
    """Une notification par destinataire ; relancer la commande ne crée pas de doublon."""
    created = 0
    label = LABELS[violation["rule"]]
    name = f"{user.first_name} {user.last_name}".strip() or user.email
    period = violation["period_start"].isoformat()
    if violation["period_end"] != violation["period_start"]:
        period += f" au {violation['period_end'].isoformat()}"
    for recipient in recipients(user):
        _, was_created = Notification.objects.get_or_create(
            dedup_key=f"compliance:{violation['rule']}:{user.id}:{period}:{recipient.id}",
            defaults={
                "user": recipient,
                "type": Notification.Type.COMPLIANCE_ALERT,
                "title": f"Alerte de conformité : {label}",
                "body": (
                    f"{name} ({period}) : {violation['measured']} h mesurées "
                    f"pour une limite de {violation['limit']:g} h."
                ),
                "payload": {
                    "rule": violation["rule"],
                    "user": str(user.id),
                    "period_start": violation["period_start"].isoformat(),
                    "period_end": violation["period_end"].isoformat(),
                    "measured": violation["measured"],
                    "limit": violation["limit"],
                },
                "channels": [Channel.IN_APP, Channel.EMAIL],
            },
        )
        created += was_created
    return created
