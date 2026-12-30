# pyright: reportAttributeAccessIssue=false

import datetime

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.notifications.models import Notification
from apps.schedules.models import Schedule
from apps.system.models import SystemSettings
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 1, 5)
URL = "/api/v1/schedules/"


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture(autouse=True)
def on_that_monday(monkeypatch):
    """A remote day is asked for today or later: today is MONDAY."""
    now = datetime.datetime.combine(MONDAY, datetime.time(8), tzinfo=datetime.UTC)
    monkeypatch.setattr("django.utils.timezone.now", lambda: now)
    

@pytest.fixture
def team_data():
    manager = ManagerFactory()
    member = UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=member, joined_at=MONDAY)
    return {"manager": manager, "member": member}


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def office_day(user, by, **fields):
    """A day planned at the office, by a manager unless said otherwise."""
    values = {
        "date": MONDAY,
        "planned_start": datetime.time(9, 0),
        "planned_end": datetime.time(17, 0),
        **fields,
    }
    return Schedule.objects.create(user=user, created_by=by, **values)


def request_url(slot):
    return f"{URL}{slot.id}/remote-request/"


class TestOwnRequest:
    def test_a_request_records_when_it_was_made(self, team_data):
        member = team_data["member"]
        body = {
            "user_id": str(member.id),
            "date": MONDAY.isoformat(),
            "planned_start": "09:00",
            "planned_end": "17:00",
            "work_mode": "remote",
        }
        client_for(member).post(URL, body, format="json")

        assert Schedule.objects.get(user=member).remote_requested_at is not None

    def test_a_manager_asks_for_his_own_remote_day(self, team_data):
        """Nobody above him: his request is approved right away."""
        manager = team_data["manager"]
        body = {
            "user_id": str(manager.id),
            "date": MONDAY.isoformat(),
            "planned_start": "09:00",
            "planned_end": "17:00",
            "work_mode": "remote",
        }
        response = client_for(manager).post(URL, body, format="json")

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["remote_status"] == "approved"

    def test_a_manager_still_cannot_plan_his_own_office_day(self, team_data):
        manager = team_data["manager"]
        body = {
            "user_id": str(manager.id),
            "date": MONDAY.isoformat(),
            "planned_start": "09:00",
            "planned_end": "17:00",
            "work_mode": "office",
        }
        response = client_for(manager).post(URL, body, format="json")

        assert response.status_code == status.HTTP_403_FORBIDDEN


def ask_for(user, day):
    body = {
        "user_id": str(user.id),
        "date": day.isoformat(),
        "planned_start": "09:00",
        "planned_end": "17:00",
        "work_mode": "remote",
    }
    return client_for(user).post(URL, body, format="json")


class TestAskedDate:
    @pytest.mark.parametrize(
        ("day", "reason"),
        [
            (datetime.date(2026, 1, 2), "aujourd'hui ou un jour à venir"),
            (datetime.date(2026, 1, 10), "week-end"),
            (datetime.date(2026, 1, 11), "week-end"),
            (datetime.date(2026, 5, 1), "férié : Fête du Travail"),
        ],
    )
    def test_only_a_coming_working_day_can_be_asked(self, team_data, day, reason):
        member = team_data["member"]

        response = ask_for(member, day)

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert reason in response.data["error"]["message"]
        assert not Schedule.objects.filter(user=member).exists()

    def test_a_past_office_day_stays_at_the_office(self, team_data):
        slot = office_day(team_data["member"], team_data["manager"], date=datetime.date(2026, 1, 2))

        response = client_for(team_data["member"]).post(request_url(slot))

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        slot.refresh_from_db()
        assert slot.work_mode == "office"

    def test_today_is_read_in_paris(self, team_data, monkeypatch):
        """At 23:30 UTC on Monday it is already Tuesday in Paris."""
        late = datetime.datetime(2026, 1, 5, 23, 30, tzinfo=datetime.UTC)
        monkeypatch.setattr("django.utils.timezone.now", lambda: late)

        assert ask_for(team_data["member"], MONDAY).status_code == status.HTTP_400_BAD_REQUEST


class TestManagerWeeklyLimit:
    """A manager's days are approved by the rule: two days on site each week."""

    def test_three_remote_days_are_approved(self, team_data):
        manager = team_data["manager"]
        for offset in range(3):
            response = ask_for(manager, MONDAY + datetime.timedelta(days=offset))
            assert response.data["remote_status"] == "approved"

    def test_a_fourth_day_is_refused(self, team_data):
        manager = team_data["manager"]
        for offset in range(3):
            ask_for(manager, MONDAY + datetime.timedelta(days=offset))

        response = ask_for(manager, MONDAY + datetime.timedelta(days=3))

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "2 jours sur site" in str(response.data)
        assert Schedule.objects.filter(user=manager).count() == 3

    def test_the_next_week_starts_again(self, team_data):
        manager = team_data["manager"]
        for offset in range(3):
            ask_for(manager, MONDAY + datetime.timedelta(days=offset))

        response = ask_for(manager, MONDAY + datetime.timedelta(days=7))

        assert response.data["remote_status"] == "approved"

    def test_a_refused_day_does_not_count(self, team_data):
        manager = team_data["manager"]
        for offset in range(3):
            office_day(
                manager,
                manager,
                date=MONDAY + datetime.timedelta(days=offset),
                work_mode="remote",
                remote_status="rejected" if offset == 0 else "approved",
            )

        response = ask_for(manager, MONDAY + datetime.timedelta(days=3))

        assert response.data["remote_status"] == "approved"

    def test_a_planned_day_follows_the_same_rule(self, team_data):
        manager = team_data["manager"]
        for offset in range(3):
            ask_for(manager, MONDAY + datetime.timedelta(days=offset))
        slot = office_day(manager, AdminFactory(), date=MONDAY + datetime.timedelta(days=3))

        response = client_for(manager).post(request_url(slot))

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        slot.refresh_from_db()
        assert slot.work_mode == "office"

    def test_no_limit_when_the_setting_is_empty(self, team_data):
        SystemSettings.objects.update_or_create(id=1, defaults={"remote_max_days_per_week": None})
        manager = team_data["manager"]
        for offset in range(4):
            response = ask_for(manager, MONDAY + datetime.timedelta(days=offset))
            assert response.data["remote_status"] == "approved"


class TestRequestOnAPlannedDay:
    def test_an_office_day_becomes_a_pending_request(self, team_data):
        slot = office_day(team_data["member"], team_data["manager"])

        response = client_for(team_data["member"]).post(request_url(slot))

        assert response.status_code == status.HTTP_200_OK
        assert response.data["work_mode"] == "remote"
        assert response.data["remote_status"] == "pending"
        slot.refresh_from_db()
        assert slot.remote_requested_at is not None

    def test_the_manager_is_notified(self, team_data):
        slot = office_day(team_data["member"], team_data["manager"])

        client_for(team_data["member"]).post(request_url(slot))

        notification = Notification.objects.get(type=Notification.Type.REMOTE_REQUESTED)
        assert notification.user == team_data["manager"]

    def test_nobody_asks_for_someone_else(self, team_data):
        slot = office_day(team_data["member"], team_data["manager"])

        response = client_for(team_data["manager"]).post(request_url(slot))

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.parametrize(
        "fields",
        [{"work_mode": "remote", "remote_status": "approved"}, {"type": "leave"}],
    )
    def test_only_an_office_work_day_can_be_asked(self, team_data, fields):
        slot = office_day(team_data["member"], team_data["manager"], **fields)

        response = client_for(team_data["member"]).post(request_url(slot))

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_another_employee_does_not_see_the_slot(self, team_data):
        slot = office_day(team_data["member"], team_data["manager"])

        response = client_for(UserFactory()).post(request_url(slot))

        assert response.status_code == status.HTTP_404_NOT_FOUND


class TestCancel:
    def test_a_day_asked_from_scratch_disappears(self, team_data):
        member = team_data["member"]
        slot = office_day(member, member, work_mode="remote", remote_status="pending")

        response = client_for(member).delete(request_url(slot))

        assert response.status_code == status.HTTP_204_NO_CONTENT
        assert not Schedule.objects.filter(pk=slot.pk).exists()

    def test_a_planned_day_goes_back_to_the_office(self, team_data):
        slot = office_day(team_data["member"], team_data["manager"])
        client = client_for(team_data["member"])
        client.post(request_url(slot))

        response = client.delete(request_url(slot))

        assert response.status_code == status.HTTP_200_OK
        assert response.data["work_mode"] == "office"
        assert response.data["remote_status"] == ""

    def test_a_decided_request_cannot_be_cancelled(self, team_data):
        member = team_data["member"]
        slot = office_day(member, member, work_mode="remote", remote_status="approved")

        response = client_for(member).delete(request_url(slot))

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_nobody_cancels_for_someone_else(self, team_data):
        member = team_data["member"]
        slot = office_day(member, member, work_mode="remote", remote_status="pending")

        response = client_for(team_data["manager"]).delete(request_url(slot))

        assert response.status_code == status.HTTP_400_BAD_REQUEST


def test_back_to_the_office_clears_the_request(team_data):
    """Used to fail with a 500: the database refused a status without remote work."""
    member = team_data["member"]
    slot = office_day(member, member, work_mode="remote", remote_status="pending")

    response = client_for(team_data["manager"]).patch(
        f"{URL}{slot.id}/", {"work_mode": "office"}, format="json"
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.data["remote_status"] == ""
