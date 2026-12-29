"""Which clock-in and clock-out reminders are due right now.

A reminder goes to a person who has work planned today (office, remote or
training), is not absent and has not turned reminders off:

- before the first slot starts, twice (the first and second delays), as long
  as they have not clocked in today; a late run sends only the latest one;
- before the last slot ends, once, as long as their clock is still open.

A reminder is due from its time until the slot starts or ends: a run that
comes late still sends it, a run after the slot does not. Each one carries a
dedup key, so running the job again never sends it twice.
"""

import datetime
from dataclasses import dataclass
from zoneinfo import ZoneInfo

from apps.absences.selectors import absences_on
from apps.clocks.models import Clock
from apps.notifications.models import Notification
from apps.schedules.models import Schedule
from apps.system.models import SystemSettings
from apps.users.models import UserPreferences

BUSINESS_TZ = ZoneInfo("Europe/Paris")
WORKING_TYPES = (Schedule.Type.WORK, Schedule.Type.TRAINING)


@dataclass(frozen=True)
class Reminder:
    user_id: object
    type: str
    payload: dict
    dedup_key: str


def _at(day, time):
    return datetime.datetime.combine(day, time, tzinfo=BUSINESS_TZ)


def _delays(preferences, defaults):
    """(first, second, clock-out) delays in minutes, the person's or the company's."""
    first = second = out = None
    if preferences is not None:
        first = preferences.first_clock_in_reminder_min
        second = preferences.second_clock_in_reminder_min
        out = preferences.clock_out_reminder_min
    return (
        first if first is not None else defaults.default_first_reminder_min,
        second if second is not None else defaults.default_second_reminder_min,
        out if out is not None else defaults.default_clock_out_reminder_min,
    )


def due_reminders(now) -> list[Reminder]:
    today = now.astimezone(BUSINESS_TZ).date()
    days = {}
    for slot in Schedule.objects.filter(
        date=today, type__in=WORKING_TYPES, user__is_active=True
    ).exclude(remote_status=Schedule.RemoteStatus.REJECTED):
        start, end = days.get(slot.user_id, (slot.planned_start, slot.planned_end))
        days[slot.user_id] = (min(start, slot.planned_start), max(end, slot.planned_end))
    if not days:
        return []

    user_ids = list(days)
    absent = absences_on(user_ids, today)
    preferences = {p.user_id: p for p in UserPreferences.objects.filter(user_id__in=user_ids)}
    day_start = _at(today, datetime.time.min)
    clocks = Clock.objects.filter(user_id__in=user_ids).exclude(status=Clock.Status.SUPERSEDED)
    clocked_in = set(
        clocks.filter(
            clock_in__gte=day_start, clock_in__lt=day_start + datetime.timedelta(days=1)
        ).values_list("user_id", flat=True)
    )
    open_clock = set(
        clocks.filter(clock_out__isnull=True, status=Clock.Status.ACTIVE).values_list(
            "user_id", flat=True
        )
    )
    defaults = SystemSettings.load()

    due = []
    for user_id, (start, end) in days.items():
        mine = preferences.get(user_id)
        if user_id in absent or (mine is not None and not mine.reminders_enabled):
            continue
        first, second, out = _delays(mine, defaults)
        starts_at, ends_at = _at(today, start), _at(today, end)

        if user_id not in clocked_in:
            # Only the latest reminder whose time has come: a late run sends
            # one message, not both.
            ranks = sorted((("first", first), ("second", second)), key=lambda r: -r[1])
            passed = [r for r, m in ranks if starts_at - datetime.timedelta(minutes=m) <= now]
            if passed and now < starts_at:
                due.append(
                    Reminder(
                        user_id,
                        Notification.Type.CLOCK_IN_REMINDER,
                        {"start": start.strftime("%H:%M")},
                        f"clock_in_reminder:{user_id}:{today}:{passed[-1]}",
                    )
                )
        if user_id in open_clock and ends_at - datetime.timedelta(minutes=out) <= now < ends_at:
            due.append(
                Reminder(
                    user_id,
                    Notification.Type.CLOCK_OUT_REMINDER,
                    {"end": end.strftime("%H:%M")},
                    f"clock_out_reminder:{user_id}:{today}",
                )
            )
    return due
