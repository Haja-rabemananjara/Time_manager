"""Week by week figures of one team, without anything about a person.

Watching each employee all the time would be out of proportion with the goal,
which is to spot an overloaded team. So the figures are averages, the current
week is left out (no live tracking), and a week where too few people clocked
in is hidden: an average over two people almost gives the hours of each.
"""

from dataclasses import replace
from datetime import timedelta

from django.db.models import Q

from apps.clocks.selectors import LOCAL_TZ
from apps.reports import comparison, compliance, kpis

# Below this number of people, a figure could point at someone.
MIN_PEOPLE = comparison.MIN_PEOPLE

INDICATORS = ("avg_hours", "violations", "gap_hours", "remote_percent")


def _finished_weeks(date_from, date_to):
    """(Monday, Sunday) of the whole weeks of the period that are over."""
    last_day = min(date_to, kpis._today() - timedelta(days=1))
    monday = date_from + timedelta(days=-date_from.weekday() % 7)
    weeks = []
    while monday + timedelta(days=6) <= last_day:
        weeks.append((monday, monday + timedelta(days=6)))
        monday += timedelta(weeks=1)
    return weeks


def _week_data(data, monday, sunday):
    """The data of the whole period, cut to one week."""
    clocks = {}
    for user_id, rows in data.clocks.items():
        inside = [
            clock
            for clock in rows
            if monday <= clock.clock_in.astimezone(LOCAL_TZ).date() <= sunday
        ]
        if inside:
            clocks[user_id] = inside
    return replace(data, start=monday, end=sunday, clocks=clocks)


def _week_figures(data, people, violations):
    """The indicators of one week, all None when too few people clocked in."""
    active = [user for user in people if user.pk in data.clocks]
    if len(active) < MIN_PEOPLE:
        return dict.fromkeys(INDICATORS)
    under_contract = [user for user in people if user.pk in data.contracts]
    hours = [kpis._worked_hours(data, user) for user in active]
    return {
        "avg_hours": round(sum(hours) / len(hours), 1),
        # A weekly rule is counted in the week it ends in.
        "violations": sum(
            data.start <= violation["period_end"] <= data.end
            for user in people
            for violation in violations[user.pk]
        ),
        "gap_hours": (
            comparison._contract_gap(data, people) if len(under_contract) >= MIN_PEOPLE else None
        ),
        "remote_percent": comparison._remote_percent(data, active),
    }


def team_trends(team, date_from, date_to):
    """One row per finished week. The number of queries does not grow with the weeks."""
    limits = comparison.thresholds()
    report = {
        "team": {"id": team.pk, "name": team.name},
        "min_people": MIN_PEOPLE,
        "thresholds": limits,
        "weeks": [],
    }
    weeks = _finished_weeks(date_from, date_to)
    if not weeks:
        return report

    start, end = weeks[0][0], weeks[-1][1]
    memberships = list(
        team.memberships.filter(
            Q(left_at__isnull=True) | Q(left_at__gte=start), joined_at__lte=end
        ).select_related("user")
    )
    everyone = list({row.user_id: row.user for row in memberships}.values())
    data = kpis.period_data(everyone, start, end)
    violations = compliance.find_violations_bulk(everyone, start, end)

    for monday, sunday in weeks:
        people = {
            row.user_id: row.user
            for row in memberships
            if row.joined_at <= sunday and (row.left_at is None or row.left_at >= monday)
        }
        figures = _week_figures(_week_data(data, monday, sunday), list(people.values()), violations)
        hidden = figures["avg_hours"] is None
        report["weeks"].append(
            {
                "week_start": monday,
                "hidden": hidden,
                **figures,
                "alerts": [] if hidden else comparison._alerts(figures, limits),
            }
        )
    return report
