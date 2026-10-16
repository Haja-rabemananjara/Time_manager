from django.db import transaction

from apps.audit.models import AuditLog
from apps.teams.models import Team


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
