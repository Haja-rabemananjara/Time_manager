from django.db import transaction
from django.db.models import F
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.teams.models import Team, TeamMembership
from apps.users.models import User


class TeamNotEmptyError(Exception):
    pass


# Team fields whose change is journaled (by name, never by value).
AUDITED_TEAM_FIELDS = ("name", "description")


@transaction.atomic
def create_team(*, actor, **fields):
    team = Team.objects.create(**fields)
    record(
        actor=actor,
        action=AuditLog.Action.TEAM_CREATED,
        entity_type="Team",
        entity_id=team.id,
        details={"manager": str(team.manager_id)},
    )
    return team


@transaction.atomic
def update_team(*, team, actor, **changes):
    old_manager_id = team.manager_id
    changed_fields = [
        field
        for field in AUDITED_TEAM_FIELDS
        if field in changes and getattr(team, field) != changes[field]
    ]
    for field, value in changes.items():
        setattr(team, field, value)
    team.save()
    if team.manager_id != old_manager_id:
        record(
            actor=actor,
            action=AuditLog.Action.TEAM_MANAGER_REASSIGNED,
            entity_type="Team",
            entity_id=team.id,
            details={"from": str(old_manager_id), "to": str(team.manager_id)},
        )
    if changed_fields:
        record(
            actor=actor,
            action=AuditLog.Action.TEAM_UPDATED,
            entity_type="Team",
            entity_id=team.id,
            details={"fields": changed_fields},
        )
    return team


@transaction.atomic
def delete_team(*, team, actor):
    if team.memberships.filter(left_at__isnull=True).exists():
        raise TeamNotEmptyError
    record(
        actor=actor,
        action=AuditLog.Action.TEAM_DELETED,
        entity_type="Team",
        entity_id=team.id,
    )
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


@transaction.atomic
def end_memberships(*, user, actor):
    """Closes every current membership of a departing employee; the rows stay as history."""
    today = timezone.localdate()
    memberships = TeamMembership.objects.filter(user=user, left_at__isnull=True)
    for membership in memberships.select_related("team"):
        membership.left_at = max(today, membership.joined_at)
        membership.save(update_fields=["left_at"])
        _audit_membership(team=membership.team, user=user, actor=actor, change="removed")


def _audit_membership(*, team, user, actor, change):
    record(
        actor=actor,
        action=AuditLog.Action.TEAM_MEMBERSHIP_CHANGED,
        entity_type="Team",
        entity_id=team.id,
        details={"user": str(user.id), "change": change},
    )


def manages_user(manager_id, user_id) -> bool:
    """True if `user_id` is a CURRENT member of a team managed by `manager_id`."""
    return Team.objects.filter(
        manager_id=manager_id,
        memberships__user_id=user_id,
        memberships__left_at__isnull=True,
    ).exists()


def managers_of(user_id):
    """Active managers of the user's CURRENT teams, never the user themself."""
    return (
        User.objects.filter(
            is_active=True,
            managed_teams__memberships__user_id=user_id,
            managed_teams__memberships__left_at__isnull=True,
        )
        .exclude(pk=user_id)
        .distinct()
    )


def managers_by_user(user_ids) -> dict:
    """managers_of() for many people in one query; people without one are left out."""
    managers = {}
    rows = TeamMembership.objects.filter(
        user_id__in=user_ids, left_at__isnull=True, team__manager__is_active=True
    ).select_related("team__manager")
    for row in rows:
        manager = row.team.manager
        found = managers.get(row.user_id, [])
        if manager.pk != row.user_id and manager not in found:
            managers[row.user_id] = [*found, manager]
    return managers


def managed_user_ids(manager_id) -> list:
    """Ids of all CURRENT members of the teams managed by `manager_id`."""
    return list(
        TeamMembership.objects.filter(
            team__manager_id=manager_id,
            left_at__isnull=True,
        )
        .values_list("user_id", flat=True)
        .distinct()
    )


def ids_left_to_managers(admin_id):
    """People whose requests are not for this admin: an active manager decides.

    Same rule as managers_of(). An admin can lead a team too: its members are
    then theirs to decide, so they are not in the result.
    """
    return (
        TeamMembership.objects.filter(left_at__isnull=True, team__manager__is_active=True)
        .exclude(user_id=F("team__manager_id"))
        .exclude(user_id__in=managed_user_ids(admin_id))
        .values("user_id")
    )


def without_team(user_ids) -> set:
    """Ids among `user_ids` that belong to no team today (a team manager has one)."""
    in_a_team = set(
        TeamMembership.objects.filter(user_id__in=user_ids, left_at__isnull=True).values_list(
            "user_id", flat=True
        )
    )
    managing = set(
        Team.objects.filter(manager_id__in=user_ids).values_list("manager_id", flat=True)
    )
    return set(user_ids) - in_a_team - managing


def find_team_by_name(name):
    """The team with this name, whatever the case, or None."""
    return Team.objects.filter(name__iexact=name).first()
