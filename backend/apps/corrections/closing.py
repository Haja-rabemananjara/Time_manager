"""What is still open before a month is closed: the hours are not final yet.

HR sees the waiting corrections under the manager who has to decide, and can
send that manager a reminder. A person in two teams appears under both
managers, since either can decide; the totals count each request once.

A forgotten departure too old to be corrected is only counted: nobody can
declare it any more, so it must not keep the month open forever.
"""

from collections import defaultdict
from datetime import timedelta

from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.clocks.selectors import BUSINESS_TZ, incomplete_clocks, period_bounds
from apps.corrections import services
from apps.corrections.models import CorrectionRequest
from apps.notifications.selectors import already_sent
from apps.teams.services import managers_by_user


def _reminder_key(manager_id):
    """One reminder per manager and per day, whoever asks for it."""
    today = timezone.now().astimezone(BUSINESS_TZ).date()
    return f"corrections_reminder:{manager_id}:{today}"


def _pending(until):
    """Requests about a day up to `until`, the longest waiting first."""
    _, end = period_bounds(until, until)
    return (
        CorrectionRequest.objects.filter(
            status=CorrectionRequest.Status.PENDING, proposed_clock_in__lt=end
        )
        .select_related("requester")
        .order_by("created_at")
    )


def _undeclared(until):
    """Forgotten departures up to `until` with no request waiting for an answer."""
    waiting = CorrectionRequest.objects.filter(
        status=CorrectionRequest.Status.PENDING, original_clock__isnull=False
    )
    return incomplete_clocks(until).exclude(pk__in=waiting.values("original_clock"))


def _oldest_declarable():
    """Same limit as a correction request: before it, the API refuses."""
    return timezone.now() - timedelta(days=services.MAX_BACKDATE_DAYS)


def undeclared_departures(users, until):
    """The forgotten departures these people can still declare, oldest first."""
    return (
        _undeclared(until)
        .filter(user__in=users, clock_in__gte=_oldest_declarable())
        .select_related("user")
        .order_by("clock_in")
    )


def open_anomalies(until):
    """Waiting corrections per manager, and forgotten departures nobody declared."""
    corrections = list(_pending(until))
    oldest = _oldest_declarable()
    undeclared, expired = [], 0
    for user_id, clock_in in _undeclared(until).values_list("user_id", "clock_in"):
        if clock_in < oldest:
            expired += 1
        else:
            undeclared.append(user_id)
    managers = managers_by_user({row.requester_id for row in corrections} | set(undeclared))

    people = {None: None}
    corrections_of, undeclared_of = defaultdict(list), defaultdict(int)
    for user_id, deciders in managers.items():
        people.update({manager.pk: manager for manager in deciders})
        managers[user_id] = [manager.pk for manager in deciders]
    # Without a manager, the admins decide: the group None.
    for row in corrections:
        for manager_id in managers.get(row.requester_id, [None]):
            corrections_of[manager_id].append(row)
    for user_id in undeclared:
        for manager_id in managers.get(user_id, [None]):
            undeclared_of[manager_id] += 1

    sent = already_sent([_reminder_key(manager_id) for manager_id in people if manager_id])
    groups = [
        {
            "manager": manager,
            "corrections": corrections_of[manager_id],
            "undeclared": undeclared_of[manager_id],
            "reminded_today": _reminder_key(manager_id) in sent,
        }
        for manager_id, manager in people.items()
        if corrections_of[manager_id] or undeclared_of[manager_id]
    ]
    groups.sort(key=lambda group: (-len(group["corrections"]), -group["undeclared"]))
    return {
        "until": until,
        "total_corrections": len(corrections),
        "total_undeclared": len(undeclared),
        "total_expired": expired,
        "groups": groups,
    }


def remind(manager_id, until):
    """Tells a manager what waits for them. False when already told today."""
    for group in open_anomalies(until)["groups"]:
        manager = group["manager"]
        if manager is not None and manager.pk == manager_id and group["corrections"]:
            return services.send_closing_reminder(
                manager, len(group["corrections"]), until, _reminder_key(manager_id)
            )
    raise ValidationError("Ce manager n'a aucune correction en attente sur cette période.")
