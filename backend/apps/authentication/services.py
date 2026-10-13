from rest_framework.exceptions import ValidationError


def change_password(user, old_password: str, new_password: str) -> None:
    """
    Changes a user's password after verifying the old one.

    Raises a ValidationError if the old password is incorrect.
    The strength of the new password is already validated by the serializer.
    """
    if not user.check_password(old_password):
        raise ValidationError({"old_password": "Current password is incorrect."})

    user.set_password(new_password)
    user.save(update_fields=["password"])
