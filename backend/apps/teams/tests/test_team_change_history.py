"""An employee who changes team keeps their whole history (RH-5).

Clocks belong to the person, not to the team: a move closes the old
membership and opens a new one, and nothing recorded before is lost.
"""

import datetime

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 11, 2)
TUESDAY = MONDAY + datetime.timedelta(days=1)
WEDNESDAY = MONDAY + datetime.timedelta(days=2)
THURSDAY = MONDAY + datetime.timedelta(days=3)
SUNDAY = MONDAY + datetime.timedelta(days=6)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def data():
    """Alice leaves Support on Wednesday and joins Finance on Thursday."""
    alice = UserFactory()
    support = Team.objects.create(name="Support", manager=ManagerFactory())
    finance = Team.objects.create(name="Finance", manager=ManagerFactory())
    TeamMembership.objects.create(
        team=support,
        user=alice,
        joined_at=datetime.date(2026, 10, 1),
        left_at=WEDNESDAY,
    )
    TeamMembership.objects.create(team=finance, user=alice, joined_at=THURSDAY)
    work(alice, MONDAY, 9, 17)
    work(alice, TUESDAY, 9, 13)
    work(alice, THURSDAY, 9, 17)
    return {"alice": alice, "support": support, "finance": finance}


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def at(day, hour):
    return datetime.datetime.combine(day, datetime.time(hour), tzinfo=LOCAL_TZ)


def work(user, day, start_hour, end_hour):
    return Clock.objects.create(
        user=user,
        work_mode="office",
        clock_in=at(day, start_hour),
        clock_out=at(day, end_hour),
    )


def team_report(team, date_from, date_to):
    response = client_for(team.manager).get(
        f"/api/v1/reports/team/{team.id}/",
        {"from": date_from.isoformat(), "to": date_to.isoformat()},
    )
    assert response.status_code == status.HTTP_200_OK
    return {row["user"]["id"]: row for row in response.data["per_member"]}


class TestHistoryAfterATeamChange:
    def test_clocks_from_both_teams_stay_in_her_own_history(self, data):
        response = client_for(data["alice"]).get(
            "/api/v1/clocks/me",
            {"date_from": at(MONDAY, 0).isoformat(), "date_to": at(SUNDAY, 23).isoformat()},
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data["count"] == 3

    def test_old_team_report_keeps_her_hours_from_before_the_move(self, data):
        members = team_report(data["support"], MONDAY, TUESDAY)
        assert members[str(data["alice"].id)]["total_hours"] == 12.0

    def test_new_team_report_ignores_her_before_she_joined(self, data):
        members = team_report(data["finance"], MONDAY, TUESDAY)
        assert str(data["alice"].id) not in members


class TestMovingThroughTheApi:
    def test_move_closes_the_old_membership_and_keeps_the_clocks(self):
        today = timezone.localdate()
        bob = UserFactory()
        support = Team.objects.create(name="Support", manager=ManagerFactory())
        finance = Team.objects.create(name="Finance", manager=ManagerFactory())
        TeamMembership.objects.create(
            team=support, user=bob, joined_at=today - datetime.timedelta(days=30)
        )
        work(bob, today - datetime.timedelta(days=1), 9, 17)

        removed = client_for(support.manager).delete(
            f"/api/v1/teams/{support.id}/members/{bob.id}/"
        )
        added = client_for(finance.manager).post(
            f"/api/v1/teams/{finance.id}/members/", {"user_id": str(bob.id)}
        )

        assert removed.status_code == status.HTTP_204_NO_CONTENT
        assert added.status_code == status.HTTP_201_CREATED
        old = TeamMembership.objects.get(team=support, user=bob)
        new = TeamMembership.objects.get(team=finance, user=bob)
        assert old.left_at == today
        assert (new.joined_at, new.left_at) == (today, None)
        assert Clock.objects.filter(user=bob).count() == 1
        changes = AuditLog.objects.filter(
            action=AuditLog.Action.TEAM_MEMBERSHIP_CHANGED, details__user=str(bob.id)
        ).values_list("details__change", flat=True)
        assert sorted(changes) == ["added", "removed"]
