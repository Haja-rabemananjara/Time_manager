"""A decided correction can be traced in the audit log: before, after, why."""

from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.corrections import services
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def people():
    manager = ManagerFactory()
    employee = UserFactory()
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=employee, joined_at=timezone.localdate())
    return manager, employee


def ask(employee, original=None):
    start = original.clock_in if original else timezone.now() - timedelta(days=2)
    return services.create_correction(
        requester=employee,
        clock_in=start - timedelta(hours=1),
        clock_out=start + timedelta(hours=8),
        reason="Badge oublié",
        original_clock_id=original.id if original else None,
    )


def audit_lines():
    client = APIClient()
    client.force_authenticate(AdminFactory())
    response = client.get(reverse("audit-log-list"), {"action": "correction_decided"})
    return response.data["results"]


def test_an_approval_keeps_before_after_who_and_why(people):
    manager, employee = people
    start = timezone.now() - timedelta(days=2)
    original = Clock.objects.create(
        user=employee, clock_in=start, clock_out=start + timedelta(hours=8), work_mode="office"
    )
    request = ask(employee, original)

    services.approve(correction_id=request.id, reviewer=manager, comment="Vu avec le badge")

    [line] = audit_lines()
    details = line["details"]
    assert str(line["actor"]) == str(manager.id)
    assert line["occurred_at"]
    assert details["user"] == str(employee.id)
    assert details["before_in"] == original.clock_in.isoformat()
    assert details["before_out"] == original.clock_out.isoformat()
    assert details["after_in"] == request.proposed_clock_in.isoformat()
    assert details["after_out"] == request.proposed_clock_out.isoformat()
    assert line["explanation"] == {"reason": "Badge oublié", "comment": "Vu avec le badge"}
    assert "Badge oublié" not in str(details)


def test_a_rejected_forgotten_arrival_has_no_before(people):
    manager, employee = people
    request = ask(employee)

    services.reject(correction_id=request.id, reviewer=manager, comment="Jour de congé")

    [line] = audit_lines()
    assert line["details"]["before_in"] is None
    assert line["details"]["before_out"] is None
    assert line["explanation"]["comment"] == "Jour de congé"


def test_other_lines_have_no_explanation(people):
    client = APIClient()
    admin = AdminFactory()
    client.force_authenticate(admin)
    _, employee = people
    client.patch(reverse("user-detail", args=[employee.id]), {"role": "manager"}, format="json")

    response = client.get(reverse("audit-log-list"))

    assert response.data["results"]
    assert all(line["explanation"] is None for line in response.data["results"])
