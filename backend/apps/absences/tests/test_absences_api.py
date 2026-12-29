import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.absences.models import Absence
from apps.absences.views import AbsenceViewSet
from apps.audit.models import AuditLog
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/absences/"
MONDAY = datetime.date(2026, 11, 2)
FRIDAY = MONDAY + datetime.timedelta(days=4)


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
    TeamMembership.objects.create(team=team, user=member, joined_at=MONDAY)
    return {"admin": admin, "manager": manager, "member": member, "outsider": outsider}


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def make_absence(user, type=Absence.Type.PAID_LEAVE, start=MONDAY, end=FRIDAY):
    return Absence.objects.create(
        user=user, created_by=user, type=type, start_date=start, end_date=end
    )


def payload(user, type="paid_leave", start=MONDAY, end=FRIDAY):
    return {
        "user_id": str(user.id),
        "type": type,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
    }


def detail(absence):
    return f"{URL}{absence.id}/"


class TestList:
    def test_anonymous_gets_401(self, data):
        assert APIClient().get(URL).status_code == status.HTTP_401_UNAUTHORIZED

    def test_visibility_follows_the_planning_rules(self, data):
        for user in data.values():
            make_absence(user)
        assert client_for(data["member"]).get(URL).data["count"] == 1
        assert client_for(data["manager"]).get(URL).data["count"] == 2
        assert client_for(data["admin"]).get(URL).data["count"] == 4

    def test_period_filter_returns_absences_that_overlap_it(self, data):
        make_absence(data["member"], start=MONDAY, end=FRIDAY)
        later = MONDAY + datetime.timedelta(days=14)
        make_absence(data["member"], start=later, end=later)
        wednesday = MONDAY + datetime.timedelta(days=2)
        response = client_for(data["manager"]).get(
            URL, {"user": data["member"].id, "date_from": wednesday, "date_to": wednesday}
        )
        assert response.data["count"] == 1
        assert response.data["results"][0]["start_date"] == MONDAY.isoformat()

    def test_filters_by_team(self, data):
        for user in data.values():
            make_absence(user)
        team = Team.objects.get(name="Support")
        response = client_for(data["admin"]).get(URL, {"team": team.id})
        assert [row["user"]["id"] for row in response.data["results"]] == [str(data["member"].id)]

    def test_invalid_filter_gets_400(self, data):
        response = client_for(data["manager"]).get(URL, {"date_to": "demain"})
        assert response.status_code == status.HTTP_400_BAD_REQUEST


class TestSensitiveReasons:
    def test_manager_does_not_see_a_health_reason(self, data):
        absence = make_absence(data["member"], type=Absence.Type.SICK)
        response = client_for(data["manager"]).get(detail(absence))
        assert response.data["type"] == "absence"

    def test_manager_sees_a_paid_leave(self, data):
        absence = make_absence(data["member"], type=Absence.Type.PAID_LEAVE)
        assert client_for(data["manager"]).get(detail(absence)).data["type"] == "paid_leave"

    @pytest.mark.parametrize("viewer", ["admin", "member"])
    def test_admin_and_employee_see_the_reason(self, data, viewer):
        absence = make_absence(data["member"], type=Absence.Type.FAMILY)
        assert client_for(data[viewer]).get(detail(absence)).data["type"] == "family"

    def test_reason_is_hidden_in_the_create_response_too(self, data):
        response = client_for(data["manager"]).post(URL, payload(data["member"], type="sick"))
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["type"] == "absence"
        assert Absence.objects.get().type == Absence.Type.SICK


class TestCreate:
    def test_manager_records_an_absence_for_his_team(self, data):
        response = client_for(data["manager"]).post(URL, payload(data["member"]))
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["created_by"] == data["manager"].id
        log = AuditLog.objects.get(entity_type="Absence")
        assert log.action == AuditLog.Action.ABSENCE_CHANGED
        assert log.actor == data["manager"]
        assert log.details == {
            "user": str(data["member"].id),
            "change": "created",
            "start_date": MONDAY.isoformat(),
            "end_date": FRIDAY.isoformat(),
        }

    def test_the_reason_never_reaches_the_journal(self, data):
        client_for(data["manager"]).post(URL, payload(data["member"], type="sick"))
        log = AuditLog.objects.get(entity_type="Absence")
        assert "sick" not in str(log.details)
        assert not {"type", "reason"} & set(log.details)

    def test_manager_gets_403_outside_his_team(self, data):
        response = client_for(data["manager"]).post(URL, payload(data["outsider"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_employee_gets_403(self, data):
        response = client_for(data["member"]).post(URL, payload(data["member"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_end_before_start_gets_400(self, data):
        response = client_for(data["admin"]).post(
            URL, payload(data["member"], start=FRIDAY, end=MONDAY)
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_unknown_type_gets_400(self, data):
        response = client_for(data["admin"]).post(URL, payload(data["member"], type="holiday"))
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_overlapping_absence_gets_409(self, data):
        make_absence(data["member"], start=MONDAY, end=FRIDAY)
        thursday = MONDAY + datetime.timedelta(days=3)
        next_week = MONDAY + datetime.timedelta(days=8)
        response = client_for(data["manager"]).post(
            URL, payload(data["member"], start=thursday, end=next_week)
        )
        assert response.status_code == status.HTTP_409_CONFLICT
        assert Absence.objects.count() == 1

    def test_absence_starting_the_next_day_is_allowed(self, data):
        make_absence(data["member"], start=MONDAY, end=FRIDAY)
        saturday = FRIDAY + datetime.timedelta(days=1)
        response = client_for(data["manager"]).post(
            URL, payload(data["member"], start=saturday, end=saturday)
        )
        assert response.status_code == status.HTTP_201_CREATED


class TestUpdateDelete:
    def test_manager_extends_an_absence(self, data):
        absence = make_absence(data["member"])
        new_end = FRIDAY + datetime.timedelta(days=3)
        response = client_for(data["manager"]).patch(
            detail(absence), {"end_date": new_end.isoformat()}
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data["end_date"] == new_end.isoformat()
        log = AuditLog.objects.get(entity_type="Absence")
        assert log.action == AuditLog.Action.ABSENCE_CHANGED
        assert log.actor == data["manager"]
        assert log.details == {
            "user": str(data["member"].id),
            "change": "updated",
            "start_date": MONDAY.isoformat(),
            "end_date": new_end.isoformat(),
        }

    def test_update_into_an_overlap_gets_409(self, data):
        later = MONDAY + datetime.timedelta(days=7)
        make_absence(data["member"], start=later, end=later)
        absence = make_absence(data["member"])
        response = client_for(data["manager"]).patch(
            detail(absence), {"end_date": later.isoformat()}
        )
        assert response.status_code == status.HTTP_409_CONFLICT

    def test_manager_cannot_move_an_absence_to_an_outsider(self, data):
        absence = make_absence(data["member"])
        response = client_for(data["manager"]).patch(
            detail(absence), {"user_id": str(data["outsider"].id)}
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_manager_cannot_edit_his_own_absence(self, data):
        absence = make_absence(data["manager"])
        response = client_for(data["manager"]).patch(detail(absence), {"type": "rtt"})
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_put_is_not_allowed(self, data):
        absence = make_absence(data["member"])
        response = client_for(data["admin"]).put(detail(absence), {})
        assert response.status_code == status.HTTP_405_METHOD_NOT_ALLOWED

    def test_manager_deletes_an_absence(self, data):
        absence = make_absence(data["member"])
        response = client_for(data["manager"]).delete(detail(absence))
        assert response.status_code == status.HTTP_204_NO_CONTENT
        assert not Absence.objects.exists()
        log = AuditLog.objects.get(entity_type="Absence")
        assert log.action == AuditLog.Action.ABSENCE_CHANGED
        assert log.actor == data["manager"]
        assert log.details == {
            "user": str(data["member"].id),
            "change": "deleted",
            "start_date": MONDAY.isoformat(),
            "end_date": FRIDAY.isoformat(),
        }

    def test_employee_cannot_delete(self, data):
        absence = make_absence(data["member"])
        response = client_for(data["member"]).delete(detail(absence))
        assert response.status_code == status.HTTP_403_FORBIDDEN


def test_str(data):
    assert "paid_leave" in str(make_absence(data["member"]))


def test_queryset_is_empty_for_schema_generation():
    view = AbsenceViewSet()
    view.swagger_fake_view = True
    assert view.get_queryset().count() == 0
