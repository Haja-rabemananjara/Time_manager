"""Open anomalies before a month is closed: grouping, reminders and rights."""

from datetime import date, datetime, timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.corrections.models import CorrectionRequest
from apps.notifications.models import Notification
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/corrections/closing/"
REMIND = f"{URL}remind/"
UNTIL = "2026-11-30"


@pytest.fixture(autouse=True)
def now(monkeypatch):
    """December 1st at noon: a correction goes back to November 1st at noon."""
    monkeypatch.setattr(timezone, "now", lambda: datetime(2026, 12, 1, 12, tzinfo=LOCAL_TZ))


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def employee_of(*managers):
    user = UserFactory()
    for manager in managers:
        team, _ = Team.objects.get_or_create(name=f"Team {manager.pk}", manager=manager)
        TeamMembership.objects.create(team=team, user=user, joined_at=date(2026, 1, 1))
    return user


def forgotten(user, day):
    start = datetime(2026, 11, day, 9, tzinfo=LOCAL_TZ)
    return Clock.objects.create(
        user=user, clock_in=start, work_mode="office", status=Clock.Status.INCOMPLETE
    )


def ask(user, start, clock=None):
    return CorrectionRequest.objects.create(
        requester=user,
        original_clock=clock,
        proposed_clock_in=start,
        proposed_clock_out=start + timedelta(hours=8),
        reason="Rendez-vous personnel",
    )


def closing(until=UNTIL):
    return client_for(AdminFactory()).get(URL, {"until": until}).data


def test_requests_are_grouped_under_the_manager_who_decides():
    busy, calm = ManagerFactory(), ManagerFactory()
    first, second = employee_of(busy), employee_of(calm)
    for day in (3, 4):
        clock = forgotten(first, day)
        ask(first, clock.clock_in, clock)
    ask(second, datetime(2026, 11, 5, 9, tzinfo=LOCAL_TZ))

    data = closing()

    assert data["total_corrections"] == 3
    assert data["total_undeclared"] == 0
    assert [group["manager"]["id"] for group in data["groups"]] == [str(busy.pk), str(calm.pk)]
    [oldest, _] = data["groups"][0]["corrections"]
    assert oldest["requester"]["id"] == str(first.pk)
    assert "reason" not in oldest


def test_only_open_requests_up_to_the_last_day_are_listed():
    user = employee_of(ManagerFactory())
    ask(user, datetime(2026, 11, 30, 9, tzinfo=LOCAL_TZ))
    ask(user, datetime(2026, 12, 1, 0, tzinfo=LOCAL_TZ))
    decided = ask(user, datetime(2026, 11, 3, 9, tzinfo=LOCAL_TZ))
    decided.status = CorrectionRequest.Status.REJECTED
    decided.decided_at = decided.created_at
    decided.save()

    assert closing()["total_corrections"] == 1


def test_a_forgotten_departure_nobody_declared_is_counted():
    manager = ManagerFactory()
    forgotten(employee_of(manager), 3)

    data = closing()

    assert data["total_undeclared"] == 1
    [group] = data["groups"]
    assert (group["corrections"], group["undeclared"]) == ([], 1)


def test_a_departure_too_old_to_be_declared_does_not_keep_the_month_open():
    forgotten(employee_of(ManagerFactory()), 1)

    data = closing()

    assert data["groups"] == []
    assert (data["total_undeclared"], data["total_expired"]) == (0, 1)


def test_two_managers_see_the_same_request_counted_once():
    first, second = ManagerFactory(), ManagerFactory()
    ask(employee_of(first, second), datetime(2026, 11, 3, 9, tzinfo=LOCAL_TZ))

    data = closing()

    assert len(data["groups"]) == 2
    assert data["total_corrections"] == 1


def test_without_another_manager_the_admins_decide():
    manager = ManagerFactory()
    team = Team.objects.create(name="Own", manager=manager)
    TeamMembership.objects.create(team=team, user=manager, joined_at=date(2026, 1, 1))
    ask(manager, datetime(2026, 11, 3, 9, tzinfo=LOCAL_TZ))
    forgotten(UserFactory(), 4)

    [group] = closing()["groups"]

    assert group["manager"] is None
    assert (len(group["corrections"]), group["undeclared"]) == (1, 1)


def test_a_manager_is_reminded_once_a_day():
    manager = ManagerFactory()
    user = employee_of(manager)
    ask(user, datetime(2026, 11, 3, 9, tzinfo=LOCAL_TZ))
    client = client_for(AdminFactory())
    body = {"manager": str(manager.pk), "until": UNTIL}
    assert closing()["groups"][0]["reminded_today"] is False

    assert client.post(REMIND, body, format="json").data == {"sent": True}
    assert client.post(REMIND, body, format="json").data == {"sent": False}

    [notification] = Notification.objects.filter(user=manager)
    assert notification.type == "corrections_reminder"
    assert notification.body == (
        "1 demande attend votre décision pour la période jusqu'au 30/11/2026."
    )
    assert closing()["groups"][0]["reminded_today"] is True


def test_the_reminder_counts_the_requests():
    manager = ManagerFactory()
    user = employee_of(manager)
    for day in (3, 4):
        ask(user, datetime(2026, 11, day, 9, tzinfo=LOCAL_TZ))

    client_for(AdminFactory()).post(
        REMIND, {"manager": str(manager.pk), "until": UNTIL}, format="json"
    )

    assert Notification.objects.get(user=manager).body.startswith("2 demandes attendent")


def test_nothing_is_sent_when_nothing_waits():
    manager = ManagerFactory()
    forgotten(employee_of(manager), 3)

    response = client_for(AdminFactory()).post(
        REMIND, {"manager": str(manager.pk), "until": UNTIL}, format="json"
    )

    assert response.status_code == 400
    assert not Notification.objects.exists()


@pytest.mark.parametrize("factory", [UserFactory, ManagerFactory])
def test_only_admins_have_access(factory):
    client = client_for(factory())

    assert client.get(URL, {"until": UNTIL}).status_code == 403
    assert client.post(REMIND, {}, format="json").status_code == 403


def test_the_last_day_is_required():
    assert client_for(AdminFactory()).get(URL).status_code == 400


def test_more_requests_cost_no_more_queries(django_assert_max_num_queries):
    for _ in range(5):
        ask(employee_of(ManagerFactory()), datetime(2026, 11, 3, 9, tzinfo=LOCAL_TZ))
    client = client_for(AdminFactory())

    with django_assert_max_num_queries(4):
        assert len(client.get(URL, {"until": UNTIL}).data["groups"]) == 5
