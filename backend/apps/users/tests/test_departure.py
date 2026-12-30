"""An employee who leaves loses access at once and keeps their history (RH-29)."""

import datetime

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.authentication.models import Session
from apps.clocks.models import Clock
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db
PASSWORD = "TestPass123!"


@pytest.fixture
def alice():
    return UserFactory(password=PASSWORD)


def sign_in(user):
    response = APIClient().post(
        reverse("auth-login"), {"email": user.email, "password": PASSWORD}, format="json"
    )
    return response.data


def leaves(user):
    """An admin deactivates the account, as on the Users page."""
    client = APIClient()
    client.force_authenticate(AdminFactory())
    response = client.delete(reverse("user-detail", args=[user.id]))
    assert response.status_code == status.HTTP_204_NO_CONTENT


class TestAccessEndsAtOnce:
    def test_every_device_is_signed_out(self, alice):
        sign_in(alice)
        sign_in(alice)

        leaves(alice)

        assert Session.objects.filter(user=alice).count() == 2
        assert not Session.objects.filter(user=alice, revoked_at__isnull=True).exists()

    def test_a_token_still_valid_is_refused(self, alice):
        tokens = sign_in(alice)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

        leaves(alice)

        assert client.get("/api/v1/users/me/").status_code == status.HTTP_401_UNAUTHORIZED
        refreshed = APIClient().post(
            reverse("auth-refresh"), {"refresh": tokens["refresh"]}, format="json"
        )
        assert refreshed.status_code == status.HTTP_401_UNAUTHORIZED


class TestTheTeamKeepsAManager:
    @pytest.mark.parametrize("way", ["own account", "deletion", "deactivation"])
    def test_a_manager_cannot_leave_a_team_behind(self, way):
        manager, admin = ManagerFactory(), AdminFactory()
        Team.objects.create(name="Support", manager=manager)
        Team.objects.create(name="Finance", manager=manager)
        client = APIClient()
        client.force_authenticate(manager if way == "own account" else admin)
        detail = reverse("user-detail", args=[manager.id])
        response = {
            "own account": lambda: client.delete("/api/v1/users/me/"),
            "deletion": lambda: client.delete(detail),
            "deactivation": lambda: client.patch(detail, {"is_active": False}, format="json"),
        }[way]()

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "Finance, Support" in response.data["error"]["message"]
        manager.refresh_from_db()
        assert manager.is_active

    def test_a_manager_leaves_once_the_team_has_another_one(self):
        manager = ManagerFactory()
        team = Team.objects.create(name="Support", manager=manager)
        team.manager = ManagerFactory()
        team.save()

        leaves(manager)

        manager.refresh_from_db()
        assert not manager.is_active

        
class TestHistoryIsKept:
    def test_she_leaves_her_team_and_keeps_her_clocks(self, alice):
        today = timezone.localdate()
        support = Team.objects.create(name="Support", manager=ManagerFactory())
        TeamMembership.objects.create(
            team=support, user=alice, joined_at=today - datetime.timedelta(days=30)
        )
        Clock.objects.create(
            user=alice,
            work_mode="office",
            clock_in=timezone.now() - datetime.timedelta(days=1, hours=8),
            clock_out=timezone.now() - datetime.timedelta(days=1),
        )

        leaves(alice)

        alice.refresh_from_db()
        assert not alice.is_active
        assert alice.deactivated_at is not None
        assert TeamMembership.objects.get(team=support, user=alice).left_at == today
        assert Clock.objects.filter(user=alice).count() == 1
        log = AuditLog.objects.get(action=AuditLog.Action.TEAM_MEMBERSHIP_CHANGED)
        assert log.details == {"user": str(alice.id), "change": "removed"}

    def test_a_team_she_was_due_to_join_is_closed_on_its_first_day(self, alice):
        start = timezone.localdate() + datetime.timedelta(days=7)
        finance = Team.objects.create(name="Finance", manager=ManagerFactory())
        TeamMembership.objects.create(team=finance, user=alice, joined_at=start)

        leaves(alice)

        assert TeamMembership.objects.get(team=finance, user=alice).left_at == start
