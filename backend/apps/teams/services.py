from django.db import transaction
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.teams.models import Team, TeamMembership


class TeamNotEmptyError(Exception):
    pass


def create_team(**fields):
    return Team.objects.create(**fields)


@transaction.atomic
def update_team(*, team, actor, **changes):
    old_manager_id = team.manager_id
    for field, value in changes.items():
        setattr(team, field, value)
    team.save()
    if team.manager_id != old_manager_id:
        AuditLog.objects.create(
            actor=actor,
            action=AuditLog.Action.TEAM_MANAGER_REASSIGNED,
            entity_type="Team",
            entity_id=team.id,
            details={"from": str(old_manager_id), "to": str(team.manager_id)},
        )
    return team


def delete_team(*, team):
    if team.memberships.filter(left_at__isnull=True).exists():
        raise TeamNotEmptyError
    team.delete()


class AlreadyMemberError(Exception):
    pass


@transaction.atomic
def add_member(*, team, user, actor):
    if team.memberships.filter(user=user, left_at__isnull=True).exists():
        raise AlreadyMemberError
    membership = TeamMembership.objects.create(
        team=team,
        user=user,
        joined_at=timezone.localdate(),
    )
    _audit_membership(team=team, user=user, actor=actor, change="added")
    return membership


@transaction.atomic
def remove_member(*, membership, actor):
    membership.left_at = timezone.localdate()
    membership.save(update_fields=["left_at"])
    _audit_membership(team=membership.team, user=membership.user, actor=actor, change="removed")
    return membership


def _audit_membership(*, team, user, actor, change):
    AuditLog.objects.create(
        actor=actor,
        action=AuditLog.Action.TEAM_MEMBERSHIP_CHANGED,
        entity_type="Team",
        entity_id=team.id,
        details={"user": str(user.id), "change": change},
    )
