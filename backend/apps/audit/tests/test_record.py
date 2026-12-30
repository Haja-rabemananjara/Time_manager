import uuid
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.audit.services import (
    ALLOWED_DETAILS,
    FORBIDDEN_KEYS,
    AuditPayloadError,
    record,
    record_many,
)
from apps.users.tests.factories import UserFactory

pytestmark = pytest.mark.django_db


def call(**overrides):
    arguments = {
        "actor": None,
        "action": AuditLog.Action.USER_CREATED,
        "entity_type": "User",
        "entity_id": uuid.uuid4(),
        "details": {"role": "employee"},
    }
    return record(**{**arguments, **overrides})


def test_an_allowed_key_is_accepted_and_stored():
    actor = UserFactory()
    line = call(actor=actor)
    stored = AuditLog.objects.get(pk=line.pk)
    assert stored.actor == actor
    assert stored.action == AuditLog.Action.USER_CREATED
    assert stored.details == {"role": "employee"}


def test_actor_none_means_the_system():
    assert call(actor=None).actor is None


def test_details_are_optional():
    assert call(details=None).details == {}


@pytest.mark.parametrize("key", ["password", "email", "phone", "reason", "hash"])
def test_a_forbidden_key_is_refused(key):
    with pytest.raises(AuditPayloadError, match="interdite"):
        call(details={key: "x"})
    assert not AuditLog.objects.exists()


@pytest.mark.parametrize("key", ["password_hash", "Email", "phone_number", "absence_reason"])
def test_a_forbidden_word_inside_a_key_is_refused(key):
    with pytest.raises(AuditPayloadError, match="interdite"):
        call(details={key: "x"})


def test_a_forbidden_key_is_refused_even_if_someone_whitelists_it(monkeypatch):
    monkeypatch.setitem(ALLOWED_DETAILS, "User", {"role", "email"})
    with pytest.raises(AuditPayloadError, match="interdite"):
        call(details={"email": "a@b.c"})


def test_no_whitelist_contains_a_forbidden_word():
    for entity_type, keys in ALLOWED_DETAILS.items():
        for key in keys:
            assert not any(word in key for word in FORBIDDEN_KEYS), (entity_type, key)


def test_an_unknown_key_is_refused():
    with pytest.raises(AuditPayloadError, match="non autorisée"):
        call(details={"nickname": "x"})


def test_a_key_allowed_for_another_entity_is_refused():
    with pytest.raises(AuditPayloadError, match="non autorisée"):
        call(entity_type="Absence", details={"role": "admin"})


def test_an_unknown_entity_type_is_refused():
    with pytest.raises(AuditPayloadError, match="Type d'entité"):
        call(entity_type="Unknown", details={})


def test_an_unknown_action_is_refused():
    with pytest.raises(AuditPayloadError, match="Action inconnue"):
        call(action="hacked")


@pytest.mark.parametrize(
    "value",
    [{"old": "a", "new": "b"}, [{"old": "a"}], [["a", "b"]]],
)
def test_a_raw_diff_is_refused(value):
    with pytest.raises(AuditPayloadError, match="pas de diff brut"):
        call(details={"fields": value})


def test_a_list_of_field_names_is_accepted():
    assert call(details={"fields": ["first_name", "pole"]}).details == {
        "fields": ["first_name", "pole"]
    }


def test_a_report_export_line_is_accepted():
    line = call(
        action=AuditLog.Action.DATA_EXPORTED,
        entity_type="Report",
        details={"format": "csv", "scope": "team", "from": "2026-01-01", "to": "2026-01-31"},
    )
    assert line.details["format"] == "csv"


def many(**overrides):
    row = {
        "actor": None,
        "action": AuditLog.Action.USER_CREATED,
        "entity_type": "User",
        "entity_id": uuid.uuid4(),
        "details": {"role": "employee"},
        "occurred_at": timezone.now() - timedelta(days=3),
    }
    return record_many([{**row, **overrides}])


def test_record_many_keeps_the_time_it_is_given():
    """record() cannot backdate a line, which the demo seed needs."""
    moment = timezone.now() - timedelta(days=5)
    many(occurred_at=moment)
    assert AuditLog.objects.get().occurred_at == moment


def test_record_many_accepts_no_details_and_no_entity():
    many(details=None, entity_id=None)
    stored = AuditLog.objects.get()
    assert stored.details == {}
    assert stored.entity_id is None


def test_record_many_refuses_a_forbidden_key():
    with pytest.raises(AuditPayloadError, match="interdite"):
        many(details={"email": "a@b.c"})
    assert not AuditLog.objects.exists()


def test_record_many_refuses_an_unknown_action():
    with pytest.raises(AuditPayloadError, match="Action inconnue"):
        many(action="hacked")
    assert not AuditLog.objects.exists()
