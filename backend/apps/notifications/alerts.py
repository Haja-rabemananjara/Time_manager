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
"""

import datetime

from apps.clocks.models import Clock
from apps.clocks.selectors import FORGOTTEN_LOOKBACK_DAYS, left_open
from apps.notifications.models import Notification
from apps.notifications.reminders import BUSINESS_TZ, Reminder
from apps.system.models import SystemSettings
from apps.users.models import User


def _duration(delta: datetime.timedelta) -> str:
    """9 h 30, the way the app writes a length of time."""
    minutes = int(delta.total_seconds() // 60)
    return f"{minutes // 60} h {minutes % 60:02d}"


def _managers_of(user_id):
    """Active managers of the person's current teams, never the person."""
    return (
        User.objects.filter(
            is_active=True,
            managed_teams__memberships__user_id=user_id,
            managed_teams__memberships__left_at__isnull=True,
        )
        .exclude(pk=user_id)
        .distinct()
    )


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
            for manager in _managers_of(clock.user_id):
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
