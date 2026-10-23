from django.db.models import Q

from apps.users.models import User


def team_members_of(manager):
    return User.objects.filter(
        team_memberships__team__manager=manager,
        team_memberships__left_at__isnull=True,
    )


def visible_users(actor):
    """Comptes dont actor peut consulter le planning."""
    if actor.role == User.Role.ADMIN:
        return User.objects.all()
    if actor.role == User.Role.MANAGER:
        return User.objects.filter(Q(pk=actor.pk) | Q(pk__in=team_members_of(actor)))
    return User.objects.filter(pk=actor.pk)


def can_plan(actor, user):
    """Vrai si actor peut créer ou modifier les créneaux de user."""
    if actor.role == User.Role.ADMIN:
        return True
    return team_members_of(actor).filter(pk=user.pk).exists()
