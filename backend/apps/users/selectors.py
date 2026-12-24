"""Questions about who a user is and what is set up for them."""

from apps.users.models import User, WorkContract


def active_admin_ids() -> list:
    """Ids of the admins who can sign in."""
    return list(
        User.objects.filter(role=User.Role.ADMIN, is_active=True).values_list("pk", flat=True)
    )


def without_contract(user_ids, day) -> set:
    """Ids among `user_ids` with no contract in effect on `day`."""
    with_contract = (
        WorkContract.objects.filter(user_id__in=user_ids, start_date__lte=day)
        .exclude(end_date__lt=day)
        .values_list("user_id", flat=True)
    )
    return set(user_ids) - set(with_contract)
