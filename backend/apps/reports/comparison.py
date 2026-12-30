"""The same three indicators for every team, so that teams can be compared.

Definitions and alert thresholds: legal violations above zero, average gap to
the contract beyond 2 hours per week of the period, and a remote share above
what the company policy allows. Figures are per team only, never per person.
"""

from collections import defaultdict

from django.db.models import Q

from apps.reports import alerts, compliance, kpis
from apps.schedules.models import WorkMode
from apps.system.selectors import remote_max_days_per_week
from apps.teams.models import TeamMembership


def thresholds(gap_hours=alerts.HOURS_GAP):
    """What raises an alert. The remote one follows the company settings.

    The gap is the one of a week by default, a longer period passes its own.
    """
    days = remote_max_days_per_week()
    return {
        "violations": 0,
        "gap_hours": alerts.HOURS_GAP,
        "remote_percent": None if days is None else round(100 * days / kpis.WORKDAYS_PER_WEEK, 1),
    }


def _members_by_team(teams, date_from, date_to):
    """Who belonged to each team at some point of the period, in one query."""
    members = defaultdict(dict)
    rows = TeamMembership.objects.filter(
        Q(left_at__isnull=True) | Q(left_at__gte=date_from),
        team__in=teams,
        joined_at__lte=date_to,
    ).select_related("user")
    for row in rows:
        members[row.team_id][row.user_id] = row.user
    return {team_id: list(users.values()) for team_id, users in members.items()}


def _contract_gap(data, members):
    """Average of worked minus owed hours, over the members who have a contract."""
    gaps = []
    for user in members:
        due = kpis._contract_hours(data, user)
        if due is not None:
            gaps.append(kpis._worked_hours(data, user) - due)
    return round(sum(gaps) / len(gaps), 1) if gaps else None


def _remote_percent(data, members):
    """Share of the clocked days spent entirely remote."""
    days = []
    for user in members:
        remote_by_day = {}
        for clock in data.clocks.get(user.pk, ()):
            day = clock.clock_in.astimezone(kpis.LOCAL_TZ).date()
            is_remote = clock.work_mode == WorkMode.REMOTE
            remote_by_day[day] = remote_by_day.get(day, True) and is_remote
        days += remote_by_day.values()
    return round(100 * sum(days) / len(days), 1) if days else None


def _alerts(row, limits):
    found = []
    if row["violations"] > limits["violations"]:
        found.append("violations")
    if row["gap_hours"] is not None and abs(row["gap_hours"]) > limits["gap_hours"]:
        found.append("gap_hours")
    remote, limit = row["remote_percent"], limits["remote_percent"]
    if remote is not None and limit is not None and remote > limit:
        found.append("remote_percent")
    return found


def compare_teams(teams, date_from, date_to):
    """One row per team. The number of queries does not grow with the teams."""
    teams = list(teams)
    members = _members_by_team(teams, date_from, date_to)
    everyone = list({user.pk: user for users in members.values() for user in users}.values())
    data = kpis.period_data(everyone, date_from, date_to)
    violations = compliance.find_violations_bulk(everyone, date_from, date_to)
    limits = thresholds(alerts.gap_limit(date_from, date_to, data.today))

    rows = []
    for team in teams:
        people = members.get(team.pk, [])
        row = {
            "team": {"id": team.pk, "name": team.name},
            "members": len(people),
            "violations": sum(len(violations[user.pk]) for user in people),
            "gap_hours": _contract_gap(data, people),
            "remote_percent": _remote_percent(data, people),
        }
        row["alerts"] = _alerts(row, limits)
        rows.append(row)
    return {"thresholds": limits, "teams": rows}
