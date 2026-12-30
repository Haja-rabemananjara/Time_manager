from django.db import transaction
from rest_framework.exceptions import ValidationError

from .sessions import close_others


@transaction.atomic
def change_password(user, old_password: str, new_password: str, sid: str | None = None) -> None:
    """
    Changes a user's password after verifying the old one.

    Raises a ValidationError if the old password is incorrect.
    The strength of the new password is already validated by the serializer.
    Every other device is signed out: someone who knew the old password must
    not stay connected. `sid` is the session of this device, which stays open.
    """
    if not user.check_password(old_password):
        raise ValidationError({"old_password": "Current password is incorrect."})

    user.set_password(new_password)
    user.save(update_fields=["password"])
    close_others(user, keep=sid)
