import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.schedules import services
from apps.schedules.models import Schedule, ScheduleTemplate
from apps.schedules.views import ScheduleTemplateViewSet, ScheduleViewSet
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

SCHEDULES = "/api/v1/schedules/"
TEMPLATES = "/api/v1/schedule-templates/"
DAY = datetime.date(2026, 11, 2)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def data():
    admin = AdminFactory()
    manager = ManagerFactory()
    member = UserFactory()
    outsider = UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=member, joined_at=DAY)
    return {"admin": admin, "manager": manager, "member": member, "outsider": outsider}


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def make_slot(user, start="09:00", end="12:00", day=DAY, by=None):
    return Schedule.objects.create(
        user=user,
        created_by=by or user,
        date=day,
        planned_start=start,
        planned_end=end,
    )


def slot_payload(user, start="09:00", end="12:00", day=DAY):
    return {
        "user_id": str(user.id),
        "date": day.isoformat(),
        "planned_start": start,
        "planned_end": end,
    }


def users_in(response):
    return {row["user"]["id"] for row in response.data["results"]}


class TestScheduleList:
    def test_anonymous_gets_401(self, data):
        assert APIClient().get(SCHEDULES).status_code == status.HTTP_401_UNAUTHORIZED

    def test_employee_sees_only_his_schedule(self, data):
        for user in data.values():
            make_slot(user)
        response = client_for(data["member"]).get(SCHEDULES)
        assert response.status_code == status.HTTP_200_OK
        assert users_in(response) == {str(data["member"].id)}

    def test_manager_sees_himself_and_his_team(self, data):
        for user in data.values():
            make_slot(user)
        response = client_for(data["manager"]).get(SCHEDULES)
        assert users_in(response) == {str(data["manager"].id), str(data["member"].id)}

    def test_admin_sees_everyone(self, data):
        for user in data.values():
            make_slot(user)
        assert len(users_in(client_for(data["admin"]).get(SCHEDULES))) == 4

    def test_filters_by_user_and_dates(self, data):
        make_slot(data["member"], day=DAY)
        make_slot(data["member"], day=DAY + datetime.timedelta(days=7))
        make_slot(data["manager"], day=DAY)
        response = client_for(data["manager"]).get(
            SCHEDULES,
            {"user": data["member"].id, "date_from": DAY, "date_to": DAY},
        )
        assert response.data["count"] == 1
        assert response.data["results"][0]["date"] == DAY.isoformat()

    def test_filters_by_team(self, data):
        """An admin reads one team, not the slots of the whole company."""
        team = Team.objects.get(name="Support")
        TeamMembership.objects.create(team=team, user=data["outsider"], joined_at=DAY, left_at=DAY)
        for user in data.values():
            make_slot(user)
        response = client_for(data["admin"]).get(SCHEDULES, {"team": team.id})
        assert users_in(response) == {str(data["member"].id)}

    def test_team_filter_does_not_open_another_team(self, data):
        other = Team.objects.create(name="Finance", manager=data["admin"])
        TeamMembership.objects.create(team=other, user=data["outsider"], joined_at=DAY)
        make_slot(data["outsider"])
        response = client_for(data["manager"]).get(SCHEDULES, {"team": other.id})
        assert response.data["count"] == 0

    def test_invalid_filter_gets_400(self, data):
        response = client_for(data["manager"]).get(SCHEDULES, {"date_from": "lundi"})
        assert response.status_code == status.HTTP_400_BAD_REQUEST


class TestScheduleCreate:
    def test_manager_plans_a_team_member(self, data):
        response = client_for(data["manager"]).post(SCHEDULES, slot_payload(data["member"]))
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["user"]["id"] == str(data["member"].id)
        assert response.data["created_by"] == data["manager"].id
        log = AuditLog.objects.get(action=AuditLog.Action.SCHEDULE_CHANGED)
        assert log.details == {"user": str(data["member"].id), "change": "created"}

    def test_manager_gets_403_outside_his_team(self, data):
        response = client_for(data["manager"]).post(SCHEDULES, slot_payload(data["outsider"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_employee_gets_403(self, data):
        response = client_for(data["member"]).post(SCHEDULES, slot_payload(data["member"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_admin_plans_anyone(self, data):
        response = client_for(data["admin"]).post(SCHEDULES, slot_payload(data["outsider"]))
        assert response.status_code == status.HTTP_201_CREATED

    def test_end_before_start_gets_400(self, data):
        payload = slot_payload(data["member"], start="12:00", end="09:00")
        response = client_for(data["manager"]).post(SCHEDULES, payload)
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_overlapping_slot_gets_409(self, data):
        make_slot(data["member"], "09:00", "12:00")
        payload = slot_payload(data["member"], "11:00", "14:00")
        response = client_for(data["manager"]).post(SCHEDULES, payload)
        assert response.status_code == status.HTTP_409_CONFLICT
        assert Schedule.objects.count() == 1

    def test_back_to_back_slots_are_allowed(self, data):
        make_slot(data["member"], "09:00", "12:00")
        payload = slot_payload(data["member"], "12:00", "17:00")
        response = client_for(data["manager"]).post(SCHEDULES, payload)
        assert response.status_code == status.HTTP_201_CREATED

    def test_same_hours_on_another_day_are_allowed(self, data):
        make_slot(data["member"])
        payload = slot_payload(data["member"], day=DAY + datetime.timedelta(days=1))
        response = client_for(data["manager"]).post(SCHEDULES, payload)
        assert response.status_code == status.HTTP_201_CREATED


class TestScheduleUpdateDelete:
    def test_manager_moves_a_slot(self, data):
        slot = make_slot(data["member"], by=data["manager"])
        response = client_for(data["manager"]).patch(
            f"{SCHEDULES}{slot.id}/", {"planned_end": "13:00"}
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data["planned_end"] == "13:00:00"

    def test_update_into_an_overlap_gets_409(self, data):
        make_slot(data["member"], "13:00", "17:00")
        slot = make_slot(data["member"], "09:00", "12:00")
        response = client_for(data["manager"]).patch(
            f"{SCHEDULES}{slot.id}/", {"planned_end": "14:00"}
        )
        assert response.status_code == status.HTTP_409_CONFLICT

    def test_manager_cannot_move_a_slot_to_an_outsider(self, data):
        slot = make_slot(data["member"])
        response = client_for(data["manager"]).patch(
            f"{SCHEDULES}{slot.id}/", {"user_id": str(data["outsider"].id)}
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_manager_cannot_edit_his_own_slot(self, data):
        slot = make_slot(data["manager"])
        response = client_for(data["manager"]).patch(
            f"{SCHEDULES}{slot.id}/", {"planned_end": "13:00"}
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_slot_outside_his_scope_is_invisible(self, data):
        slot = make_slot(data["outsider"])
        response = client_for(data["manager"]).patch(
            f"{SCHEDULES}{slot.id}/", {"planned_end": "13:00"}
        )
        assert response.status_code == status.HTTP_404_NOT_FOUND

    def test_put_is_not_allowed(self, data):
        slot = make_slot(data["member"])
        response = client_for(data["admin"]).put(f"{SCHEDULES}{slot.id}/", {})
        assert response.status_code == status.HTTP_405_METHOD_NOT_ALLOWED

    def test_manager_deletes_a_slot(self, data):
        slot = make_slot(data["member"])
        response = client_for(data["manager"]).delete(f"{SCHEDULES}{slot.id}/")
        assert response.status_code == status.HTTP_204_NO_CONTENT
        assert not Schedule.objects.exists()
        log = AuditLog.objects.get(action=AuditLog.Action.SCHEDULE_CHANGED)
        assert log.details["change"] == "deleted"

    def test_employee_cannot_delete(self, data):
        slot = make_slot(data["member"])
        response = client_for(data["member"]).delete(f"{SCHEDULES}{slot.id}/")
        assert response.status_code == status.HTTP_403_FORBIDDEN


def make_template(user, weekday=1, start="09:00", end="17:00", valid_from=DAY, valid_to=None):
    return ScheduleTemplate.objects.create(
        user=user,
        created_by=user,
        weekday=weekday,
        start_time=start,
        end_time=end,
        valid_from=valid_from,
        valid_to=valid_to,
    )


def template_payload(user, **overrides):
    payload = {
        "user_id": str(user.id),
        "weekday": 1,
        "start_time": "09:00",
        "end_time": "17:00",
        "valid_from": DAY.isoformat(),
    }
    payload.update(overrides)
    return payload


class TestScheduleTemplates:
    def test_manager_creates_a_weekly_slot(self, data):
        response = client_for(data["manager"]).post(TEMPLATES, template_payload(data["member"]))
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["weekday"] == 1
        assert response.data["valid_to"] is None

    @pytest.mark.parametrize(
        "overrides",
        [
            {"weekday": 8},
            {"start_time": "17:00", "end_time": "09:00"},
            {"valid_to": (DAY - datetime.timedelta(days=1)).isoformat()},
        ],
    )
    def test_invalid_template_gets_400(self, data, overrides):
        payload = template_payload(data["member"], **overrides)
        response = client_for(data["manager"]).post(TEMPLATES, payload)
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_overlap_on_same_weekday_gets_409(self, data):
        make_template(data["member"])
        payload = template_payload(data["member"], start_time="16:00", end_time="18:00")
        response = client_for(data["manager"]).post(TEMPLATES, payload)
        assert response.status_code == status.HTTP_409_CONFLICT

    def test_periods_that_do_not_overlap_are_allowed(self, data):
        make_template(data["member"], valid_to=DAY + datetime.timedelta(days=30))
        later = (DAY + datetime.timedelta(days=31)).isoformat()
        response = client_for(data["manager"]).post(
            TEMPLATES, template_payload(data["member"], valid_from=later)
        )
        assert response.status_code == status.HTTP_201_CREATED

    def test_period_ending_before_an_open_template_is_allowed(self, data):
        make_template(data["member"], valid_from=DAY + datetime.timedelta(days=30))
        payload = template_payload(
            data["member"], valid_to=(DAY + datetime.timedelta(days=29)).isoformat()
        )
        response = client_for(data["manager"]).post(TEMPLATES, payload)
        assert response.status_code == status.HTTP_201_CREATED

    def test_bounded_period_overlapping_an_open_template_gets_409(self, data):
        make_template(data["member"])
        payload = template_payload(
            data["member"], valid_to=(DAY + datetime.timedelta(days=10)).isoformat()
        )
        response = client_for(data["manager"]).post(TEMPLATES, payload)
        assert response.status_code == status.HTTP_409_CONFLICT

    def test_update_keeps_the_other_fields(self, data):
        template = make_template(data["member"])
        response = client_for(data["manager"]).patch(
            f"{TEMPLATES}{template.id}/", {"end_time": "16:00"}
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data["start_time"] == "09:00:00"

    def test_list_filters_by_user(self, data):
        make_template(data["member"])
        make_template(data["manager"])
        response = client_for(data["manager"]).get(TEMPLATES, {"user": data["member"].id})
        assert users_in(response) == {str(data["member"].id)}

    def test_str(self, data):
        assert str(make_template(data["member"], weekday=3)).endswith("jour 3")


class TestThirdPartyAudit:
    """Edits and deletions are journaled only when someone else makes them."""

    def audit_lines(self):
        return AuditLog.objects.filter(action=AuditLog.Action.SCHEDULE_CHANGED)

    def test_update_by_a_third_party_is_journaled(self, data):
        slot = make_slot(data["member"])
        client_for(data["manager"]).patch(f"{SCHEDULES}{slot.id}/", {"planned_end": "13:00"})
        log = self.audit_lines().get()
        assert log.actor == data["manager"]
        assert log.entity_type == "Schedule"
        assert log.details == {"user": str(data["member"].id), "change": "updated"}

    def test_update_by_the_owner_is_not_journaled(self, data):
        slot = make_slot(data["member"])
        services.update_slot(slot=slot, actor=data["member"], planned_end="13:00")
        assert not self.audit_lines().exists()

    def test_delete_by_a_third_party_is_journaled(self, data):
        slot = make_slot(data["member"])
        services.delete_slot(slot=slot, actor=data["admin"])
        log = self.audit_lines().get()
        assert log.actor == data["admin"]
        assert log.details["change"] == "deleted"

    def test_delete_by_the_owner_is_not_journaled(self, data):
        slot = make_slot(data["member"])
        services.delete_slot(slot=slot, actor=data["member"])
        assert not Schedule.objects.exists()
        assert not self.audit_lines().exists()

    def test_moving_my_own_slot_to_someone_else_is_journaled(self, data):
        slot = make_slot(data["manager"])
        services.update_slot(slot=slot, actor=data["manager"], user=data["member"])
        log = self.audit_lines().get()
        assert log.details == {"user": str(data["member"].id), "change": "updated"}

    def test_taking_over_someone_elses_slot_is_journaled(self, data):
        slot = make_slot(data["member"])
        services.update_slot(slot=slot, actor=data["manager"], user=data["manager"])
        assert self.audit_lines().count() == 1

    def test_template_edit_by_a_third_party_is_journaled_not_by_the_owner(self, data):
        template = make_template(data["member"])
        services.update_slot(slot=template, actor=data["member"], end_time="18:00")
        assert not self.audit_lines().exists()
        services.update_slot(slot=template, actor=data["manager"], end_time="19:00")
        log = self.audit_lines().get()
        assert log.entity_type == "ScheduleTemplate"
        services.delete_slot(slot=template, actor=data["manager"])
        assert self.audit_lines().count() == 2

    def test_creation_stays_journaled_even_for_ones_own_slot(self, data):
        services.create_slot(
            model=Schedule, actor=data["member"], **_own_slot_fields(data["member"])
        )
        log = self.audit_lines().get()
        assert log.actor == data["member"]
        assert log.details["change"] == "created"


def _own_slot_fields(user):
    return {
        "user": user,
        "date": DAY,
        "planned_start": datetime.time(9),
        "planned_end": datetime.time(12),
    }


@pytest.mark.parametrize("viewset", [ScheduleViewSet, ScheduleTemplateViewSet])
def test_queryset_is_empty_for_schema_generation(viewset):
    view = viewset()
    view.swagger_fake_view = True
    assert view.get_queryset().count() == 0
