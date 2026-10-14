import secrets
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.notifications.models import Channel, Notification
from apps.system.models import SystemSettings
from apps.users.models import User, UserPreferences


@transaction.atomic
def create_user(*, actor, password=None, **fields):
    password_generated = not password
    if password_generated:
        password = secrets.token_urlsafe(16)
    user = User.objects.create_user(password=password, **fields)
    UserPreferences.objects.create(user=user)
    Notification.objects.create(
        user=user,
        type=Notification.Type.ACCOUNT_CREATED,
        title="Bienvenue sur Time Manager",
        body="Votre compte a été créé. Définissez votre mot de passe pour vous connecter.",
        payload={"password_generated": password_generated},
        channels=[Channel.EMAIL, Channel.IN_APP],
        dedup_key=f"account_created:{user.id}",
    )
    AuditLog.objects.create(
        actor=actor,
        action=AuditLog.Action.USER_CREATED,
        entity_type="User",
        entity_id=user.id,
        details={"role": user.role},
    )
    return user


@transaction.atomic
def set_user_active(*, user, actor, is_active):
    if user.is_active == is_active:
        return user
    user.is_active = is_active
    if is_active:
        user.deactivated_at = None
    else:
        user.deactivated_at = timezone.now()
        user.phone = ""
        if user.avatar:
            user.avatar.delete(save=False)
    user.save(update_fields=["is_active", "deactivated_at", "phone", "avatar"])
    AuditLog.objects.create(
        actor=actor,
        action=AuditLog.Action.USER_UPDATED,
        entity_type="User",
        entity_id=user.id,
        details={"is_active": is_active},
    )
    return user


@transaction.atomic
def update_user(*, user, actor, **changes):
    is_active = changes.pop("is_active", None)
    old_role = user.role
    for field, value in changes.items():
        setattr(user, field, value)
    user.save()
    if user.role != old_role:
        AuditLog.objects.create(
            actor=actor,
            action=AuditLog.Action.ROLE_CHANGED,
            entity_type="User",
            entity_id=user.id,
            details={"from": old_role, "to": user.role},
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
    user.push_subscriptions.all().delete()
    AuditLog.objects.create(
        actor=actor,
        action=AuditLog.Action.USER_ANONYMIZED,
        entity_type="User",
        entity_id=user.id,
    )
    return user


def anonymize_expired_users(*, now=None):
    now = now or timezone.now()
    years = SystemSettings.load().anonymize_after_years
    cutoff = now - timedelta(days=365 * years)
    expired = User.objects.filter(
        is_active=False,
        deleted_at__isnull=True,
        deactivated_at__lte=cutoff,
    )
    count = 0
    for user in expired:
        anonymize_user(user=user)
        count += 1
    return count
