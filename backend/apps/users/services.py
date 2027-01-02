import secrets
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.authentication.password_reset import send_invitation
from apps.authentication.sessions import close_others
from apps.notifications.models import Channel, Notification
from apps.notifications.services import notify
from apps.system.models import SystemSettings
from apps.teams.services import end_memberships
from apps.users.models import User, UserPreferences
from apps.users.retention import erase_traces
from apps.users.wallpaper import clean_wallpaper


@transaction.atomic
def create_user(*, actor, password=None, **fields):
    """Creates the account and tells the person how to sign in.

    With a password chosen by the admin, the welcome e-mail says to use it.
    Without one, an invitation lets the person create their own.
    """
    password_generated = not password
    if password_generated:
        password = secrets.token_urlsafe(16)
    user = User.objects.create_user(password=password, **fields)
    UserPreferences.objects.create(user=user)
    payload = {
        "password_generated": password_generated,
        "login_url": f"{settings.FRONTEND_URL}/login",
    }
    notify(
        user,
        Notification.Type.ACCOUNT_CREATED,
        payload,
        channels=[Channel.IN_APP] if password_generated else [Channel.EMAIL, Channel.IN_APP],
        dedup_key=f"account_created:{user.id}",
    )
    if password_generated:
        transaction.on_commit(lambda: send_invitation(user))
    record(
        actor=actor,
        action=AuditLog.Action.USER_CREATED,
        entity_type="User",
        entity_id=user.id,
        details={"role": user.role},
    )
    return user


def _erase_wallpaper_image(user):
    """A deactivated or anonymized account keeps no imported picture."""
    preferences = UserPreferences.objects.filter(user=user).first()
    if preferences is None or not preferences.wallpaper_image:
        return
    preferences.wallpaper_image.delete(save=False)
    if preferences.wallpaper == UserPreferences.Wallpaper.CUSTOM:
        preferences.wallpaper = UserPreferences.Wallpaper.NONE
    preferences.save(update_fields=["wallpaper_image", "wallpaper", "updated_at"])


def _keep_one_admin(user):
    """Refuses to lose the last active admin: nobody could manage accounts any more.

    The admins are locked, so two of them leaving at once are checked in turn.
    """
    admins = User.objects.select_for_update().filter(role=User.Role.ADMIN, is_active=True)
    if list(admins.order_by("pk").values_list("pk", flat=True)) == [user.pk]:
        raise ValidationError(
            "C'est le dernier administrateur actif : nommez-en un autre avant cette action."
        )


def _leave_no_team_behind(user):
    """Refuses a departure that would leave a team without anyone to manage it."""
    teams = list(user.managed_teams.values_list("name", flat=True))
    if teams:
        raise ValidationError(
            f"Un administrateur doit d'abord nommer un autre manager pour : {', '.join(teams)}."
        )


@transaction.atomic
def set_user_active(*, user, actor, is_active, deleted=False):
    """Activates or deactivates an account.

    'deleted' marks a deactivation that comes from a DELETE request: the
    journal then records a deletion rather than a plain update.
    """
    if user.is_active == is_active:
        return user
    if user.role == User.Role.ADMIN and not is_active:
        _keep_one_admin(user)
    if not is_active:
        _leave_no_team_behind(user)
    user.is_active = is_active
    if is_active:
        user.deactivated_at = None
    else:
        user.deactivated_at = timezone.now()
        user.phone = ""
        if user.avatar:
            user.avatar.delete(save=False)
        _erase_wallpaper_image(user)
    user.save(update_fields=["is_active", "deactivated_at", "phone", "avatar"])
    if not is_active:
        # A departure takes effect at once: every device is signed out and the
        # employee leaves their teams, whose past membership stays as history.
        close_others(user, keep=None)
        end_memberships(user=user, actor=actor)
    record(
        actor=actor,
        action=AuditLog.Action.USER_DELETED if deleted else AuditLog.Action.USER_UPDATED,
        entity_type="User",
        entity_id=user.id,
        details={"is_active": is_active},
    )
    return user


# Personal fields whose change is journaled by name only, never by value.
# The e-mail opens the account, so its change must leave a trace. The phone is
# deliberately absent.
AUDITED_USER_FIELDS = ("email", "first_name", "last_name", "pole")

# As the web app names them.
ROLE_LABELS = {
    User.Role.EMPLOYEE: "Collaborateur",
    User.Role.MANAGER: "Manager",
    User.Role.ADMIN: "Administrateur",
}


@transaction.atomic
def update_user(*, user, actor, **changes):
    is_active = changes.pop("is_active", None)
    old_role = user.role
    if old_role == User.Role.ADMIN and changes.get("role", old_role) != old_role:
        _keep_one_admin(user)
    changed_fields = [
        field
        for field in AUDITED_USER_FIELDS
        if field in changes and getattr(user, field) != changes[field]
    ]
    for field, value in changes.items():
        setattr(user, field, value)
    user.save()
    if user.role != old_role:
        record(
            actor=actor,
            action=AuditLog.Action.ROLE_CHANGED,
            entity_type="User",
            entity_id=user.id,
            details={"from": old_role, "to": user.role},
        )
        # The person learns it at once: their menu and pages change.
        notify(user, Notification.Type.ROLE_CHANGED, {"role": ROLE_LABELS[user.role]})
    if changed_fields:
        record(
            actor=actor,
            action=AuditLog.Action.USER_UPDATED,
            entity_type="User",
            entity_id=user.id,
            details={"fields": changed_fields},
        )
    if is_active is not None:
        set_user_active(user=user, actor=actor, is_active=is_active)
    return user


@transaction.atomic
def anonymize_user(*, user, actor=None):
    if user.deleted_at is not None:
        return user
    if user.avatar:
        user.avatar.delete(save=False)
    _erase_wallpaper_image(user)
    user.email = f"anonymized-{user.id}@deleted.local"
    user.first_name = ""
    user.last_name = ""
    user.phone = ""
    user.microsoft_id = None
    user.is_active = False
    user.is_staff = False
    user.is_superuser = False
    user.deleted_at = timezone.now()
    user.set_unusable_password()
    user.save()
    erase_traces(user)
    record(
        actor=actor,
        action=AuditLog.Action.USER_ANONYMIZED,
        entity_type="User",
        entity_id=user.id,
    )
    return user


def retention_cutoff(now=None):
    """Nothing that names a former employee is kept from before this moment."""
    years = SystemSettings.load().anonymize_after_years
    return (now or timezone.now()) - timedelta(days=365 * years)


def expired_accounts(*, now=None):
    """Accounts closed for longer than the retention period, not anonymized yet."""
    return User.objects.filter(
        is_active=False,
        deleted_at__isnull=True,
        deactivated_at__lte=retention_cutoff(now),
    )


def anonymize_expired_users(*, now=None):
    count = 0
    for user in expired_accounts(now=now):
        anonymize_user(user=user)
        count += 1
    # Managers' notifications name people: they go after the same delay.
    Notification.objects.filter(created_at__lt=retention_cutoff(now)).delete()
    return count


@transaction.atomic
def set_custom_wallpaper(*, user, upload):
    """Saves an imported wallpaper, replaces the previous one and selects it."""
    image = clean_wallpaper(upload)
    preferences, _ = UserPreferences.objects.select_for_update().get_or_create(user=user)
    old = preferences.wallpaper_image.name if preferences.wallpaper_image else None
    preferences.wallpaper_image.save(image.name, image, save=False)
    preferences.wallpaper = UserPreferences.Wallpaper.CUSTOM
    preferences.save(update_fields=["wallpaper_image", "wallpaper", "updated_at"])
    if old:
        storage = preferences.wallpaper_image.storage
        transaction.on_commit(lambda: storage.delete(old))
    return preferences


@transaction.atomic
def remove_custom_wallpaper(*, user):
    """Deletes the imported image; a wallpaper that showed it goes back to none."""
    preferences, _ = UserPreferences.objects.select_for_update().get_or_create(user=user)
    if preferences.wallpaper_image:
        storage, name = preferences.wallpaper_image.storage, preferences.wallpaper_image.name
        transaction.on_commit(lambda: storage.delete(name))
        preferences.wallpaper_image = None
    if preferences.wallpaper == UserPreferences.Wallpaper.CUSTOM:
        preferences.wallpaper = UserPreferences.Wallpaper.NONE
    preferences.save(update_fields=["wallpaper_image", "wallpaper", "updated_at"])
    return preferences
