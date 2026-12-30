"""What a manager should look at, from a single rule set.

The panel, the email and the notification read this same list, so an alert
cannot say one thing on screen and another in the inbox. Nothing here is
stored: an alert exists because the data says so, not because a job wrote
a flag that can go stale.
"""

from collections import defaultdict
from datetime import timedelta

from django.utils.formats import date_format

from apps.absences.models import Absence
from apps.reports import compliance, kpis
from apps.schedules.models import Schedule, WorkMode

# Hours a person may be above or below the contract, per week.
HOURS_GAP = 2.0

DANGER = "danger"
WARNING = "warning"
INFO = "info"
SEVERITY_ORDER = {DANGER: 0, WARNING: 1, INFO: 2}


class Kind:
    NO_CLOCK = "no_clock"
    OVER_CONTRACT = "over_contract"
    UNDER_CONTRACT = "under_contract"
    ABSENCE_RETURN = "absence_return"
    LATE_REMOTE = "late_remote_request"


def _name(user):
    return f"{user.first_name} {user.last_name}".strip() or user.email


def _hours(value):
    """2.5 -> '2 h 30', -2.5 -> '-2 h 30'."""
    minutes = round(abs(value) * 60)
    return f"{'-' if value < 0 else ''}{minutes // 60} h {minutes % 60:02d}"


def gap_limit(start, end, today):
    """Hours from the contract that raise an alert: HOURS_GAP for each week gone by.

    A gap adds up with time: two hours are a lot in a week, little in a quarter.
    Today and the coming days owe nothing yet, so they do not raise the limit.
    A period shorter than a week keeps the limit of a week.
    """
    days = (min(end, today - timedelta(days=1)) - start).days + 1
    return round(HOURS_GAP * max(days / 7, 1), 1)


def _alert(kind, severity, user, title, detail, start, end, measured=None, limit=None):
    return {
        "kind": kind,
        "severity": severity,
        "user": user,
        "title": title,
        "detail": detail,
        "period_start": start,
        "period_end": end,
        "measured": measured,
        "limit": limit,
    }


def build(users, date_from, date_to):
    """Every alert about these people over the period, worst first."""
    users = list(users)
    data = kpis.period_data(users, date_from, date_to)
    found = [
        *_legal(users, date_from, date_to),
        *_contract(data, users),
        *_absence_returns(users, data.today),
        *_late_remote(users, data.today),
    ]
    found.sort(key=lambda alert: (SEVERITY_ORDER[alert["severity"]], alert["period_start"]))
    return found


def _legal(users, date_from, date_to):
    """Labour law violations, from the rules that also feed the emails."""
    by_id = {user.pk: user for user in users}
    found = []
    grouped = compliance.find_violations_bulk(users, date_from, date_to)
    for user_id, violations in grouped.items():
        user = by_id[user_id]
        for violation in violations:
            found.append(
                _alert(
                    violation["rule"],
                    DANGER,
                    user,
                    compliance.label(violation).capitalize(),
                    f"{_name(user)} : {violation['measured']} h mesurées, "
                    f"limite {violation['limit']:g} h.",
                    violation["period_start"],
                    violation["period_end"],
                    violation["measured"],
                    violation["limit"],
                )
            )
    return found


def _contract(data, users):
    """Worked hours against the contract, from the numbers the KPI already use."""
    found = []
    allowed = gap_limit(data.start, data.end, data.today)
    for user in users:
        due = kpis._contract_hours(data, user)
        if due is None:
            continue
        worked = kpis._worked_hours(data, user)
        gap = round(worked - due, 1)
        name = _name(user)
        if worked == 0 and due > 0:
            found.append(
                _alert(
                    Kind.NO_CLOCK,
                    DANGER,
                    user,
                    "Aucun pointage",
                    f"{name} n'a aucune heure enregistrée sur la période.",
                    data.start,
                    data.end,
                    worked,
                    due,
                )
            )
        elif gap > allowed:
            found.append(
                _alert(
                    Kind.OVER_CONTRACT,
                    WARNING,
                    user,
                    "Heures supplémentaires élevées",
                    f"{name} est à {_hours(gap)} au-dessus de son contrat.",
                    data.start,
                    data.end,
                    worked,
                    due,
                )
            )
        elif gap < -allowed:
            found.append(
                _alert(
                    Kind.UNDER_CONTRACT,
                    WARNING,
                    user,
                    "Heures en dessous du contrat",
                    f"{name} est à {_hours(gap)} de son contrat.",
                    data.start,
                    data.end,
                    worked,
                    due,
                )
            )
    return found


def _absence_returns(users, today):
    """Who comes back, and when. The reason stays hidden from the manager."""
    by_id = {user.pk: user for user in users}
    found = []
    coming_back = Absence.objects.filter(user_id__in=by_id, end_date__gte=today).order_by(
        "end_date"
    )
    for absence in coming_back:
        back = absence.end_date + timedelta(days=1)
        while back.weekday() >= 5:
            back += timedelta(days=1)
        user = by_id[absence.user_id]
        found.append(
            _alert(
                Kind.ABSENCE_RETURN,
                INFO,
                user,
                "Retour d'absence",
                f"{_name(user)} revient le {date_format(back, 'l j F')}.",
                absence.end_date,
                back,
            )
        )
    return found


def _late_remote(users, today):
    """Remote days still waiting for an answer after the day has passed.

    A request is late because its date is behind and nobody answered, so the
    status never needs a nightly job to flip it.
    """
    by_id = {user.pk: user for user in users}
    pending = defaultdict(list)
    forgotten = Schedule.objects.filter(
        user_id__in=by_id,
        work_mode=WorkMode.REMOTE,
        remote_status=Schedule.RemoteStatus.PENDING,
        date__lt=today,
    ).order_by("date")
    for slot in forgotten:
        pending[slot.user_id].append(slot.date)

    found = []
    for user_id, dates in pending.items():
        user = by_id[user_id]
        count = len(dates)
        label = "Demandes" if count > 1 else "Demande"
        plural = "s" if count > 1 else ""
        found.append(
            _alert(
                Kind.LATE_REMOTE,
                WARNING,
                user,
                f"{label} de télétravail en retard",
                f"{count} demande{plural} de {_name(user)} sans réponse, "
                f"la plus ancienne du {date_format(dates[0], 'j F')}.",
                dates[0],
                dates[-1],
                float(count),
            )
        )
    return found
