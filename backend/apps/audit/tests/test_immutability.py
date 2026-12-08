import pytest
from django.db import connection
from django.db.models import Q

from apps.audit.models import AuditLog, AuditLogImmutableError
from apps.users.tests.factories import UserFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def log():
    return AuditLog.objects.create(
        actor=UserFactory(), action=AuditLog.Action.USER_CREATED, entity_type="User"
    )


def test_a_new_line_can_be_created_and_read(log):
    assert AuditLog.objects.get(pk=log.pk).action == AuditLog.Action.USER_CREATED


def test_save_on_an_existing_line_is_refused(log):
    log.details = {"role": "admin"}
    with pytest.raises(AuditLogImmutableError):
        log.save()


def test_save_on_a_line_read_back_from_the_database_is_refused(log):
    stored = AuditLog.objects.get(pk=log.pk)
    with pytest.raises(AuditLogImmutableError):
        stored.save()


def test_delete_on_an_instance_is_refused(log):
    with pytest.raises(AuditLogImmutableError):
        log.delete()
    assert AuditLog.objects.filter(pk=log.pk).exists()


def test_queryset_update_is_refused(log):
    with pytest.raises(AuditLogImmutableError):
        AuditLog.objects.filter(pk=log.pk).update(entity_type="Other")
    with pytest.raises(AuditLogImmutableError):
        AuditLog.objects.update(entity_type="Other")


def test_queryset_delete_is_refused(log):
    with pytest.raises(AuditLogImmutableError):
        AuditLog.objects.filter(pk=log.pk).delete()
    with pytest.raises(AuditLogImmutableError):
        AuditLog.objects.all().delete()
    assert AuditLog.objects.filter(Q(pk=log.pk)).exists()


def test_the_line_is_unchanged_after_every_refusal(log):
    for attempt in (
        lambda: AuditLog.objects.update(action=AuditLog.Action.USER_DELETED),
        lambda: AuditLog.objects.all().delete(),
        log.delete,
    ):
        with pytest.raises(AuditLogImmutableError):
            attempt()
    stored = AuditLog.objects.get(pk=log.pk)
    assert stored.action == AuditLog.Action.USER_CREATED
    assert stored.entity_type == "User"


def test_the_purge_is_refused_outside_development(log, settings):
    settings.DEBUG = False
    with pytest.raises(AuditLogImmutableError):
        AuditLog.objects.filter(pk=log.pk).purge_in_development()
    assert AuditLog.objects.filter(pk=log.pk).exists()


def test_the_purge_takes_only_the_selected_lines(log, settings):
    """The demo seed empties its own lines, never anybody else's."""
    settings.DEBUG = True
    other = AuditLog.objects.create(
        actor=UserFactory(), action=AuditLog.Action.TEAM_CREATED, entity_type="Team"
    )
    AuditLog.objects.filter(pk=log.pk).purge_in_development()
    assert not AuditLog.objects.filter(pk=log.pk).exists()
    assert AuditLog.objects.filter(pk=other.pk).exists()


def test_the_lock_is_in_the_orm_only(log):
    """Documented limit: raw SQL still reaches the table (see docs/audit.md)."""
    with connection.cursor() as cursor:
        cursor.execute("UPDATE audit_auditlog SET entity_type = 'Raw' WHERE id = %s", [log.pk])
    assert AuditLog.objects.get(pk=log.pk).entity_type == "Raw"


def test_every_action_fits_the_column():
    max_length = AuditLog._meta.get_field("action").max_length
    assert all(len(value) <= max_length for value in AuditLog.Action.values)
