import datetime
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.teams.models import Team, TeamMembership
from apps.users.contract_services import contract_on
from apps.users.contract_views import WorkContractViewSet
from apps.users.models import WorkContract
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/contracts/"
TODAY = timezone.localdate()
LAST_YEAR = TODAY - datetime.timedelta(days=365)
NEXT_MONTH = TODAY + datetime.timedelta(days=30)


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
    TeamMembership.objects.create(team=team, user=member, joined_at=LAST_YEAR)
    return {"admin": admin, "manager": manager, "member": member, "outsider": outsider}


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def make_contract(user, hours="35", start=LAST_YEAR, end=None):
    return WorkContract.objects.create(
        user=user, weekly_hours=Decimal(hours), start_date=start, end_date=end
    )


def payload(user, hours="28", start=NEXT_MONTH):
    return {"user_id": str(user.id), "weekly_hours": hours, "start_date": start.isoformat()}


class TestList:
    def test_anonymous_gets_401(self, data):
        assert APIClient().get(URL).status_code == status.HTTP_401_UNAUTHORIZED

    def test_visibility_follows_the_planning_rules(self, data):
        for user in data.values():
            make_contract(user)
        assert client_for(data["member"]).get(URL).data["count"] == 1
        assert client_for(data["manager"]).get(URL).data["count"] == 2
        assert client_for(data["admin"]).get(URL).data["count"] == 4

    def test_filters_by_user(self, data):
        make_contract(data["member"])
        make_contract(data["manager"])
        response = client_for(data["admin"]).get(URL, {"user": data["member"].id})
        assert response.data["count"] == 1
        assert response.data["results"][0]["user"]["id"] == str(data["member"].id)

    def test_invalid_filter_gets_400(self, data):
        response = client_for(data["admin"]).get(URL, {"user": "pas-un-uuid"})
        assert response.status_code == status.HTTP_400_BAD_REQUEST


class TestCreate:
    def test_admin_records_a_first_contract_in_the_past(self, data):
        response = client_for(data["admin"]).post(
            URL, payload(data["member"], hours="35", start=LAST_YEAR)
        )
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["weekly_hours"] == "35.00"
        assert response.data["end_date"] is None
        log = AuditLog.objects.get(entity_type="WorkContract")
        assert log.details["weekly_hours"] == "35.00"

    @pytest.mark.parametrize("role", ["manager", "member"])
    def test_non_admin_gets_403(self, data, role):
        response = client_for(data[role]).post(URL, payload(data["member"]))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    @pytest.mark.parametrize("hours", ["0", "48.5"])
    def test_hours_out_of_range_get_400(self, data, hours):
        response = client_for(data["admin"]).post(URL, payload(data["member"], hours=hours))
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_inactive_user_gets_400(self, data):
        data["member"].is_active = False
        data["member"].save()
        response = client_for(data["admin"]).post(URL, payload(data["member"]))
        assert response.status_code == status.HTTP_400_BAD_REQUEST


class TestContractChange:
    def test_change_closes_the_current_contract_the_day_before(self, data):
        old = make_contract(data["member"], hours="35")
        response = client_for(data["admin"]).post(URL, payload(data["member"], hours="28"))
        assert response.status_code == status.HTTP_201_CREATED
        old.refresh_from_db()
        assert old.end_date == NEXT_MONTH - datetime.timedelta(days=1)
        assert old.weekly_hours == Decimal("35")
        assert WorkContract.objects.filter(user=data["member"]).count() == 2

    def test_change_starting_today_is_allowed(self, data):
        make_contract(data["member"])
        response = client_for(data["admin"]).post(URL, payload(data["member"], start=TODAY))
        assert response.status_code == status.HTTP_201_CREATED

    def test_change_in_the_past_is_refused(self, data):
        make_contract(data["member"])
        yesterday = TODAY - datetime.timedelta(days=1)
        response = client_for(data["admin"]).post(URL, payload(data["member"], start=yesterday))
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert WorkContract.objects.get(user=data["member"]).end_date is None

    def test_change_must_start_after_the_current_contract(self, data):
        make_contract(data["member"], start=NEXT_MONTH)
        response = client_for(data["admin"]).post(URL, payload(data["member"], start=TODAY))
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_new_contract_after_a_gap_is_allowed(self, data):
        make_contract(data["member"], end=TODAY - datetime.timedelta(days=10))
        response = client_for(data["admin"]).post(URL, payload(data["member"]))
        assert response.status_code == status.HTTP_201_CREATED

    def test_new_contract_overlapping_a_closed_one_is_refused(self, data):
        make_contract(data["member"], end=NEXT_MONTH + datetime.timedelta(days=10))
        response = client_for(data["admin"]).post(URL, payload(data["member"]))
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_past_calculations_keep_the_old_hours(self, data):
        make_contract(data["member"], hours="35")
        client_for(data["admin"]).post(URL, payload(data["member"], hours="28"))
        assert contract_on(data["member"], LAST_YEAR).weekly_hours == Decimal("35")
        assert contract_on(data["member"], TODAY).weekly_hours == Decimal("35")
        assert contract_on(data["member"], NEXT_MONTH).weekly_hours == Decimal("28")
        before_hiring = LAST_YEAR - datetime.timedelta(days=1)
        assert contract_on(data["member"], before_hiring) is None


class TestHistoryIsNeverRewritten:
    @pytest.mark.parametrize("method", ["put", "patch", "delete"])
    def test_contracts_cannot_be_edited_or_deleted(self, data, method):
        contract = make_contract(data["member"])
        response = getattr(client_for(data["admin"]), method)(f"{URL}{contract.id}/", {})
        assert response.status_code == status.HTTP_405_METHOD_NOT_ALLOWED


def test_queryset_is_empty_for_schema_generation():
    view = WorkContractViewSet()
    view.swagger_fake_view = True
    assert view.get_queryset().count() == 0
