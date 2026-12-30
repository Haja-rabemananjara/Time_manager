from datetime import date, timedelta

from django.db.models import Q

from apps.clocks.selectors import get_daily_hours, period_bounds
from apps.reports import kpis
from apps.schedules.models import Schedule, WorkMode
from apps.users.models import User
from core.holidays import holiday_name


def _period_days(date_from, date_to):
    return [date_from + timedelta(days=n) for n in range((date_to - date_from).days + 1)]


def _week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def _weeks(days):
    """Hours per week, keyed by its Monday, in period order."""
    totals: dict[date, float] = {}
    for row in days:
        week = _week_start(row["date"])
        totals[week] = totals.get(week, 0.0) + row["hours"]
    return [{"week_start": week, "hours": round(hours, 2)} for week, hours in totals.items()]


def employee_hours(user, date_from, date_to):
    """Heures travaillées par jour et par semaine (lundi) sur la période, jours vides compris."""
    worked = {
        row["date"]: row["hours"]
        for row in get_daily_hours(user, *period_bounds(date_from, date_to))
    }
    days = [
        {"date": day, "hours": worked.get(day, 0.0)} for day in _period_days(date_from, date_to)
    ]
    return {
        "date_from": date_from,
        "date_to": date_to,
        "total_hours": round(sum(row["hours"] for row in days), 2),
        "days": days,
        "weeks": _weeks(days),
    }


def _planned_slots(schedules):
    """Planned work slots per weekday (0 = Monday), on site or remote.

    A refused remote day is spent on site.
    """
    totals: dict[int, dict[str, int]] = {}
    for slot in schedules:
        remote = (
            slot.work_mode == WorkMode.REMOTE
            and slot.remote_status != Schedule.RemoteStatus.REJECTED
        )
        day = totals.setdefault(slot.date.weekday(), {"on_site": 0, "remote": 0})
        day["remote" if remote else "on_site"] += 1
    return [{"weekday": weekday, **totals[weekday]} for weekday in sorted(totals)]


def _averages(report, period_length):
    worked_days = sum(1 for row in report["days"] if row["hours"] > 0)
    total = report["total_hours"]
    return {
        "total_hours": total,
        "worked_days": worked_days,
        "daily_avg": round(total / worked_days, 2) if worked_days else 0.0,
        "weekly_avg": round(total * 7 / period_length, 2),
    }


def team_members_during(team, date_from, date_to):
    """Membres de l'équipe à un moment quelconque de la période."""
    return User.objects.filter(
        Q(team_memberships__left_at__isnull=True) | Q(team_memberships__left_at__gte=date_from),
        team_memberships__team=team,
        team_memberships__joined_at__lte=date_to,
    ).distinct()


def members_stats(members, date_from, date_to):
    """Hours, averages, contract gap and late arrivals of each member over the period.

    Everyone is read in one PeriodData, so a larger group costs no more queries.
    """
    period_length = (date_to - date_from).days + 1
    days_of_period = _period_days(date_from, date_to)
    data = kpis.period_data(members, date_from, date_to)

    per_member = []
    for member in members:
        worked = kpis.daily_hours(data, member)
        days = [{"date": day, "hours": worked.get(day, 0.0)} for day in days_of_period]
        report = {"total_hours": round(sum(row["hours"] for row in days), 2), "days": days}
        stats = _averages(report, period_length)
        due = kpis._contract_hours(data, member)
        per_member.append(
            {
                "user": member,
                **stats,
                "due_hours": due,
                "gap_hours": None if due is None else round(stats["total_hours"] - due, 1),
                "late_count": kpis.late_count(data, member),
                "weeks": _weeks(days),
                "planned_slots": _planned_slots(data.schedules.get(member.pk, [])),
            }
        )
    return per_member


def team_hours(team, date_from, date_to):
    """Team averages, computed as the mean of each member's own average.

    Every member weighs the same whatever their time in the team: the
    question is what a typical member does, not what the team totals.
    """
    members = list(team_members_during(team, date_from, date_to))
    per_member = members_stats(members, date_from, date_to)
    count = len(per_member)
    return {
        "date_from": date_from,
        "date_to": date_to,
        "daily_avg": round(sum(m["daily_avg"] for m in per_member) / count, 2) if count else 0.0,
        "weekly_avg": round(sum(m["weekly_avg"] for m in per_member) / count, 2) if count else 0.0,
        "holidays": [day for day in _period_days(date_from, date_to) if holiday_name(day)],
        "per_member": per_member,
    }
