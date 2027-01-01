"""Who is in the office today, as far as the app knows.

Read-only. The status of each person is derived from data the app already
stores, in this order of precedence:

1. An open clock started today gives ``office`` or ``remote``, from its
   work mode. Someone at work is shown there, even on a day off.
2. A sensitive absence (sick leave, family leave) gives ``unavailable``.
   The reason is never returned, to anyone, so the 3D view and the lists
   cannot leak it.
3. Any other absence covering today gives ``leave``.
4. Someone who clocked out is ``left``. They may come back after a break.
5. On a public holiday, everyone else is ``off``. On a weekend, only someone
   with no work planned is.
6. Otherwise the person is ``absent``.

Meetings and business trips have no source in the backend yet, so they are
not produced here. Nothing is simulated.
"""

from datetime import datetime, time, timedelta

from django.utils import timezone

from apps.absences.models import Absence
from apps.clocks.models import Clock
from apps.schedules.models import Schedule
from apps.schedules.selectors import visible_users
from apps.teams.models import TeamMembership
from core.holidays import holiday_name, is_workday


class PresenceStatus:
    OFFICE = "office"
    REMOTE = "remote"
    LEAVE = "leave"
    UNAVAILABLE = "unavailable"
    LEFT = "left"
    OFF = "off"
    ABSENT = "absent"


def _day_bounds(day):
    """Start and end of a local day, as aware datetimes."""
    start = timezone.make_aware(datetime.combine(day, time.min))
    return start, start + timedelta(days=1)


def _absence_status(absences):
    """Status given by the absences covering the day."""
    if any(absence.type in Absence.SENSITIVE_TYPES for absence in absences):
        return PresenceStatus.UNAVAILABLE
    return PresenceStatus.LEAVE


def _off_today(user_ids, day):
    """People nobody expects: everyone on a public holiday, and those with no
    work planned on a weekend.

    A slot planned on a public holiday does not count, as in the KPIs: nobody
    owes hours on that day.
    """
    if is_workday(day):
        return set()
    if holiday_name(day):
        return set(user_ids)
    planned = Schedule.objects.filter(
        user_id__in=user_ids,
        date=day,
        type__in=[Schedule.Type.WORK, Schedule.Type.TRAINING],
    ).values_list("user_id", flat=True)
    return set(user_ids) - set(planned)


def _away_status(absences, clocks, is_off):
    """Status of someone who is not clocked in."""
    if absences:
        return _absence_status(absences)
    if clocks and clocks[-1].clock_out:
        return PresenceStatus.LEFT
    return PresenceStatus.OFF if is_off else PresenceStatus.ABSENT


def _teams_by_user(user_ids):
    """Active team names and manager names, per user."""
    teams = {user_id: {"teams": [], "managers": []} for user_id in user_ids}
    memberships = (
        TeamMembership.objects.filter(user_id__in=user_ids, left_at__isnull=True)
        .select_related("team__manager")
        .order_by("team__name")
    )
    for membership in memberships:
        entry = teams[membership.user_id]
        entry["teams"].append(membership.team.name)
        manager = membership.team.manager
        manager_name = f"{manager.first_name} {manager.last_name}".strip() or manager.email
        if manager_name not in entry["managers"]:
            entry["managers"].append(manager_name)
    return teams


def presence_for(actor, day=None):
    """Presence entries for every active account the actor may see."""
    day = day or timezone.localdate()
    start, end = _day_bounds(day)

    people = list(
        visible_users(actor).filter(is_active=True).order_by("last_name", "first_name", "pk")
    )
    user_ids = [person.pk for person in people]

    absences_by_user = {}
    for absence in Absence.objects.filter(
        user_id__in=user_ids, start_date__lte=day, end_date__gte=day
    ):
        absences_by_user.setdefault(absence.user_id, []).append(absence)

    clocks_by_user = {}
    for clock in (
        Clock.objects.filter(user_id__in=user_ids, clock_in__gte=start, clock_in__lt=end)
        .exclude(status=Clock.Status.SUPERSEDED)
        .order_by("clock_in")
    ):
        clocks_by_user.setdefault(clock.user_id, []).append(clock)

    teams = _teams_by_user(user_ids)
    off = _off_today(user_ids, day)

    return [
        _entry(
            person,
            absences_by_user.get(person.pk, []),
            clocks_by_user.get(person.pk, []),
            teams[person.pk],
            person.pk in off,
        )
        for person in people
    ]


def _entry(person, absences, clocks, team_info, is_off):
    arrival = departure = None
    work_mode = None
    open_clock = next(
        (c for c in clocks if c.clock_out is None and c.status == Clock.Status.ACTIVE), None
    )

    if open_clock is not None:
        work_mode = open_clock.work_mode
        status = PresenceStatus.REMOTE if work_mode == "remote" else PresenceStatus.OFFICE
        arrival = clocks[0].clock_in
    else:
        status = _away_status(absences, clocks, is_off)
        # Away on a day off: the times would say more than the status.
        if clocks and not absences:
            arrival = clocks[0].clock_in
            departure = clocks[-1].clock_out

    return {
        "id": str(person.pk),
        "first_name": person.first_name,
        "last_name": person.last_name,
        "role": person.role,
        "pole": person.pole,
        "status": status,
        "work_mode": work_mode,
        "arrival": arrival.isoformat() if arrival else None,
        "departure": departure.isoformat() if departure else None,
        "teams": team_info["teams"],
        "managers": team_info["managers"],
    }
