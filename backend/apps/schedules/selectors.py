from django.db.models import Q
from django.utils import timezone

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


def can_plan(actor, user):
    """True if actor can create or modify user's time slots."""
    if actor.role == User.Role.ADMIN:
        return True
    return team_members_of(actor).filter(pk=user.pk).exists()
