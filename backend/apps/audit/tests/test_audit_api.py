import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.teams.models import Team
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

AUDIT_URL = "/api/v1/audit"
UTC = ZoneInfo("UTC")


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def make_log(actor=None, action=AuditLog.Action.USER_CREATED, at=None):
    """Creates an audit line; 'at' is the moment it happened.

    The log is append-only, so the moment is set on creation and never
    patched afterwards.
    """
    moment = {} if at is None else {"occurred_at": at}
    return AuditLog.objects.create(actor=actor, action=action, entity_type="user", **moment)


class TestAccess:
    def test_anonymous_gets_401(self):
        response = APIClient().get(AUDIT_URL)
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_employee_gets_403(self):
        response = client_for(UserFactory()).get(AUDIT_URL)
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_manager_gets_403(self):
        response = client_for(ManagerFactory()).get(AUDIT_URL)
        assert response.status_code == status.HTTP_403_FORBIDDEN

    @pytest.mark.parametrize("method", ["post", "put", "patch", "delete"])
    def test_log_cannot_be_written_through_the_api(self, method):
        send = getattr(client_for(AdminFactory()), method)
        response = send(AUDIT_URL, {}, format="json")
        assert response.status_code == status.HTTP_405_METHOD_NOT_ALLOWED


class TestListing:
    def test_admin_gets_paginated_lines_newest_first(self):
        admin = AdminFactory()
        old = make_log(actor=admin, at=datetime(2026, 10, 1, 9, 0, tzinfo=UTC))
        new = make_log(actor=admin, at=datetime(2026, 10, 20, 9, 0, tzinfo=UTC))
        response = client_for(admin).get(AUDIT_URL)
        assert response.status_code == status.HTTP_200_OK
        assert response.data["count"] == 2
        ids = [line["id"] for line in response.data["results"]]
        assert ids == [str(new.id), str(old.id)]

    def test_actor_name_is_the_full_name(self):
        admin = AdminFactory(first_name="Ada", last_name="Lovelace")
        make_log(actor=admin)
        response = client_for(admin).get(AUDIT_URL)
        assert response.data["results"][0]["actor_name"] == "Ada Lovelace"

    def test_actor_name_falls_back_to_email_when_anonymized(self):
        ghost = UserFactory(first_name="", last_name="", email="anonymized-1@deleted.local")
        make_log(actor=ghost)
        response = client_for(AdminFactory()).get(AUDIT_URL)
        assert response.data["results"][0]["actor_name"] == "anonymized-1@deleted.local"

    def test_system_action_has_no_actor(self):
        make_log(actor=None, action=AuditLog.Action.LOGIN_FAILED)
        response = client_for(AdminFactory()).get(AUDIT_URL)
        line = response.data["results"][0]
        assert line["actor"] is None
        assert line["actor_name"] is None


class TestFilters:
    def test_dates_are_inclusive_paris_days(self):
        admin = AdminFactory()
        make_log(actor=admin, at=datetime(2026, 10, 14, 21, 30, tzinfo=UTC))  # 14/10 23:30 Paris
        first = make_log(actor=admin, at=datetime(2026, 10, 14, 22, 30, tzinfo=UTC))  # 15/10 00:30
        last = make_log(actor=admin, at=datetime(2026, 10, 15, 21, 30, tzinfo=UTC))  # 15/10 23:30
        make_log(actor=admin, at=datetime(2026, 10, 15, 22, 30, tzinfo=UTC))  # 16/10 00:30 Paris
        response = client_for(admin).get(AUDIT_URL, {"from": "2026-10-15", "to": "2026-10-15"})
        assert response.status_code == status.HTTP_200_OK
        ids = [line["id"] for line in response.data["results"]]
        assert ids == [str(last.id), str(first.id)]

    def test_filter_by_actor(self):
        admin = AdminFactory()
        other = AdminFactory()
        mine = make_log(actor=admin)
        make_log(actor=other)
        response = client_for(admin).get(AUDIT_URL, {"actor": str(admin.id)})
        ids = [line["id"] for line in response.data["results"]]
        assert ids == [str(mine.id)]

    def test_filter_by_action(self):
        admin = AdminFactory()
        role_change = make_log(actor=admin, action=AuditLog.Action.ROLE_CHANGED)
        make_log(actor=admin, action=AuditLog.Action.USER_CREATED)
        response = client_for(admin).get(AUDIT_URL, {"action": "role_changed"})
        ids = [line["id"] for line in response.data["results"]]
        assert ids == [str(role_change.id)]

    def test_to_before_from_gets_400(self):
        response = client_for(AdminFactory()).get(
            AUDIT_URL, {"from": "2026-10-20", "to": "2026-10-10"}
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_unknown_action_gets_400(self):
        response = client_for(AdminFactory()).get(AUDIT_URL, {"action": "hacked"})
        assert response.status_code == status.HTTP_400_BAD_REQUEST


class TestNames:
    """Lines carry the names of the people and teams they mention, not bare UUIDs."""

    def test_target_and_people_in_details_are_named(self):
        admin = AdminFactory()
        manager = ManagerFactory(first_name="Grace", last_name="Hopper")
        member = UserFactory(first_name="Alan", last_name="Turing")
        team = Team.objects.create(name="Support", manager=manager)
        AuditLog.objects.create(
            actor=admin,
            action=AuditLog.Action.TEAM_MEMBERSHIP_CHANGED,
            entity_type="Team",
            entity_id=team.id,
            details={"user": str(member.id), "change": "added"},
        )
        names = client_for(admin).get(AUDIT_URL).data["results"][0]["names"]
        assert names == {str(team.id): "Support", str(member.id): "Alan Turing"}

    def test_values_that_are_not_people_or_teams_are_left_out(self):
        admin = AdminFactory()
        AuditLog.objects.create(
            actor=admin,
            action=AuditLog.Action.ROLE_CHANGED,
            entity_type="User",
            entity_id=uuid.uuid4(),
            details={"from": "employee", "to": "manager", "is_active": True},
        )
        line = client_for(admin).get(AUDIT_URL).data["results"][0]
        assert line["names"] == {}

    def test_a_line_without_target_or_details_has_no_names(self):
        make_log(actor=None, action=AuditLog.Action.LOGIN_FAILED)
        line = client_for(AdminFactory()).get(AUDIT_URL).data["results"][0]
        assert line["names"] == {}

    def test_an_anonymized_person_is_named_by_email(self):
        admin = AdminFactory()
        ghost = UserFactory(first_name="", last_name="", email="anonymized-2@deleted.local")
        AuditLog.objects.create(
            actor=admin,
            action=AuditLog.Action.USER_ANONYMIZED,
            entity_type="User",
            entity_id=ghost.id,
        )
        names = client_for(admin).get(AUDIT_URL).data["results"][0]["names"]
        assert names == {str(ghost.id): "anonymized-2@deleted.local"}

    def test_names_cost_the_same_queries_for_one_line_or_many(self, django_assert_max_num_queries):
        admin = AdminFactory()
        for _ in range(20):
            person = UserFactory()
            AuditLog.objects.create(
                actor=admin,
                action=AuditLog.Action.USER_CREATED,
                entity_type="User",
                entity_id=person.id,
                details={"role": "employee"},
            )
        client = client_for(admin)
        # count, page, teams, users (the authenticated user is forced, no query)
        with django_assert_max_num_queries(4):
            response = client.get(AUDIT_URL)
        assert len(response.data["results"][0]["names"]) == 1
