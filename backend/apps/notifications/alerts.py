"""Which alerts about an open clock are due right now.

Two cases, each sent once per clock (its dedup key is the clock id):

- a long day: the clock has been open for `long_shift_warning_min` (9 h 30
  by default) or more;
- a forgotten clock-out: a clock started on a previous day is still open
  after `incomplete_after_hours` (14 h by default). Only the last
  FORGOTTEN_LOOKBACK_DAYS are looked at, so a first run does not dig up
  months of history. The managers of the person's teams are told too, so
  the day gets fixed even if the person does nothing.

Alerts are not reminders: turning reminders off does not stop them.

A third case lives at the end of this file: a person who clocks in with no
team or no contract (see due_setup_alerts).
"""

import datetime

from apps.clocks.models import Clock
from apps.clocks.selectors import FORGOTTEN_LOOKBACK_DAYS, left_open
from apps.notifications.models import Notification
from apps.notifications.reminders import BUSINESS_TZ, Reminder
from apps.system.models import SystemSettings
from apps.teams.services import managers_of, without_team
from apps.users.selectors import active_admin_ids, without_contract


def _duration(delta: datetime.timedelta) -> str:
    """9 h 30, the way the app writes a length of time."""
    minutes = int(delta.total_seconds() // 60)
    return f"{minutes // 60} h {minutes % 60:02d}"


def due_alerts(now) -> list[Reminder]:
    settings = SystemSettings.load()
    long_day = datetime.timedelta(minutes=settings.long_shift_warning_min)
    today = now.astimezone(BUSINESS_TZ).date()
    oldest = datetime.datetime.combine(
        today - datetime.timedelta(days=FORGOTTEN_LOOKBACK_DAYS),
        datetime.time(0),
        tzinfo=BUSINESS_TZ,
    )

    alerts = []
    # INCOMPLETE ones too: the scheduler may have marked them just before.
    open_clocks = (
        Clock.objects.filter(
            status__in=[Clock.Status.ACTIVE, Clock.Status.INCOMPLETE],
            clock_out__isnull=True,
            user__is_active=True,
            clock_in__gte=oldest,
            clock_in__lte=now,
        )
        .select_related("user")
        .order_by("clock_in")
    )
    for clock in open_clocks:
        started = clock.clock_in.astimezone(BUSINESS_TZ)
        open_for = now - clock.clock_in
        if clock.status == Clock.Status.INCOMPLETE or left_open(
            clock.clock_in, now, settings.incomplete_after_hours
        ):
            alerts.append(
                Reminder(
                    user_id=clock.user_id,
                    type=Notification.Type.INCOMPLETE_CLOCK,
                    payload={
                        "date": started.strftime("%d/%m/%Y"),
                        "start": started.strftime("%H:%M"),
                    },
                    dedup_key=f"incomplete_clock:{clock.id}",
                )
            )
            name = f"{clock.user.first_name} {clock.user.last_name}".strip()
            for manager in managers_of(clock.user_id):
                alerts.append(
                    Reminder(
                        user_id=manager.id,
                        type=Notification.Type.CLOCK_NEEDS_REVIEW,
                        payload={
                            "employee_name": name,
                            "date": started.strftime("%d/%m/%Y"),
                            "start": started.strftime("%H:%M"),
                        },
                        dedup_key=f"clock_needs_review:{clock.id}:{manager.id}",
                    )
                )
        elif open_for >= long_day:
            alerts.append(
                Reminder(
                    user_id=clock.user_id,
                    type=Notification.Type.LONG_SHIFT_WARNING,
                    payload={
                        "start": started.strftime("%H:%M"),
                        "duration": _duration(open_for),
                    },
                    dedup_key=f"long_shift_warning:{clock.id}",
                )
            )
    return alerts


def _missing(no_team: bool, no_contract: bool) -> str:
    """What is missing, in the words of the message."""
    if no_team and no_contract:
        return "sans équipe ni contrat"
    return "sans équipe" if no_team else "sans contrat"


def due_setup_alerts(now) -> list[Reminder]:
    """Who clocked in today with no team or no contract.

    Clocking is never refused: the hours are real and must be kept. But with
    no team nobody supervises them, and with no contract no hours are due, so
    the reports cannot judge them. The person and the admins are told once
    per day. A manager counts as having a team; a contract that ended, or
    has not started, counts as no contract.
    """
    today = now.astimezone(BUSINESS_TZ).date()
    day_start = datetime.datetime.combine(today, datetime.time.min, tzinfo=BUSINESS_TZ)
    clocked = {
        clock.user_id: clock.user
        for clock in Clock.objects.filter(
            user__is_active=True, clock_in__gte=day_start, clock_in__lte=now
        )
        .exclude(status=Clock.Status.SUPERSEDED)
        .select_related("user")
    }
    if not clocked:
        return []

    user_ids = list(clocked)
    no_team = without_team(user_ids)
    no_contract = without_contract(user_ids, today)
    admin_ids = active_admin_ids()
    date = today.strftime("%d/%m/%Y")

    alerts = []
    for user_id in user_ids:
        if user_id not in no_team and user_id not in no_contract:
            continue
        missing = _missing(user_id in no_team, user_id in no_contract)
        alerts.append(
            Reminder(
                user_id=user_id,
                type=Notification.Type.MISSING_SETUP,
                payload={"date": date, "missing": missing},
                dedup_key=f"missing_setup:{user_id}:{today}",
            )
        )
        user = clocked[user_id]
        name = f"{user.first_name} {user.last_name}".strip()
        for admin_id in admin_ids:
            if admin_id == user_id:
                continue  # an admin in this state already got the message above
            alerts.append(
                Reminder(
                    user_id=admin_id,
                    type=Notification.Type.SETUP_NEEDS_REVIEW,
                    payload={"employee_name": name, "date": date, "missing": missing},
                    dedup_key=f"setup_needs_review:{user_id}:{today}:{admin_id}",
                )
            )
    return alerts
