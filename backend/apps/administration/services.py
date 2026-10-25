from apps.users.models import User
from apps.users.services import create_user, update_user


class ManagerAlreadyExistsError(Exception):
    """Raised when bootstrap is called while an active manager exists."""


class ManagerStillLeadsTeamsError(Exception):
    """Raised when demoting a user who still manages at least one team."""


class SelfRoleChangeError(Exception):
    """Raised when an admin tries to change their own role."""


def bootstrap_first_manager(*, actor, **fields):
    """Create the first manager account, only if none is active yet."""
    if User.objects.filter(role=User.Role.MANAGER, is_active=True).exists():
        raise ManagerAlreadyExistsError
    return create_user(actor=actor, role=User.Role.MANAGER, **fields)


def change_user_role(*, user, actor, role):
    """Change a user's role without leaving a team led by an employee."""
    if user.pk == actor.pk:
        raise SelfRoleChangeError
    if role == User.Role.EMPLOYEE and user.managed_teams.exists():
        raise ManagerStillLeadsTeamsError
    return update_user(user=user, actor=actor, role=role)
