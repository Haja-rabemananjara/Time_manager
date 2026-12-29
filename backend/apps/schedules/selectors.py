from collections import defaultdict

from django.db.models import Q
from django.utils import timezone

from apps.schedules.models import Schedule
from apps.users.models import User


def team_members_of(manager):
    today = timezone.localdate()
    return User.objects.filter(
        Q(team_memberships__left_at__isnull=True) | Q(team_memberships__left_at__gte=today),
        team_memberships__team__manager=manager,
    )


def visible_users(actor):
    """Accounts for which the actor can view the schedule."""
    if actor.role == User.Role.ADMIN:
        return User.objects.all()
    if actor.role == User.Role.MANAGER:
        return User.objects.filter(Q(pk=actor.pk) | Q(pk__in=team_members_of(actor)))
    return User.objects.filter(pk=actor.pk)


def active_members(team_id):
    """Accounts currently in a team: the members its page lists."""
    return User.objects.filter(
        team_memberships__team_id=team_id, team_memberships__left_at__isnull=True
    )


def can_plan(actor, user):
    """True if actor can create or modify user's time slots.

    A manager may be a member of their own team: they still never plan
    their own days, nor record their own absences. Only an admin does.
    """
    if actor.role == User.Role.ADMIN:
        return True
    if actor.pk == user.pk:
        return False
    return team_members_of(actor).filter(pk=user.pk).exists()


def managed_during(manager, date_from, date_to):
    """People in the manager's teams at any point of the period.

    Same rule as ``reports.selectors.team_members_during``, asked of a
    manager instead of a team: what a report covers and what its reader may
    open must be decided by one rule, not two.
    """
    return User.objects.filter(
        Q(team_memberships__left_at__isnull=True) | Q(team_memberships__left_at__gte=date_from),
        team_memberships__team__manager=manager,
        team_memberships__joined_at__lte=date_to,
    ).distinct()


def can_read_period(actor, user, date_from, date_to):
    """True if actor can read user's hours over this period.

    Planning looks at today, because nobody plans a slot for someone who
    left. Reading looks at the period: a manager keeps access to the hours
    of the people they were managing then.
    """
    if actor.role == User.Role.ADMIN:
        return True
    return managed_during(actor, date_from, date_to).filter(pk=user.pk).exists()


def slots_on(user_ids, day):
    """Every slot of the day for these people, by person, earliest first.

    One query whatever the number of people.
    """
    slots = defaultdict(list)
    for slot in Schedule.objects.filter(user_id__in=user_ids, date=day).order_by("planned_start"):
        slots[slot.user_id].append(slot)
    return slots
