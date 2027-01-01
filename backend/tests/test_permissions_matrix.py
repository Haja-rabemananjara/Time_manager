"""The role matrix, checked on the API itself: every route, for every role.

One line of MATRIX is one request, and the answer each caller must get:

    anonymous  nobody is signed in
    employee   a colleague of the target, in the same team
    other      a manager who does not manage the target
    manager    the manager of the target's team
    admin      an administrator

401: not signed in. 403: signed in, but not allowed. 404: this person must not
even learn that the object exists. A 400, 409 or 503 comes after the permission
check: the caller was let in, and the request itself was refused.

A new route without a line here fails test_every_route_is_in_the_matrix.
"""

import datetime
from collections import defaultdict
from types import SimpleNamespace

import pytest
from django.urls import get_resolver, resolve
from django.utils import timezone
from rest_framework.test import APIClient

from apps.absences.models import Absence, LeaveRequest
from apps.assistant import agent
from apps.authentication.models import Session
from apps.corrections.models import CorrectionRequest
from apps.feedback.models import Feedback
from apps.notifications.models import Notification
from apps.schedules.models import Schedule, ScheduleTemplate, WorkMode
from apps.teams.models import Team, TeamMembership
from apps.users.models import WorkContract
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

ROLES = ("anonymous", "employee", "other", "manager", "admin")

# Open to everyone on purpose. Adding a route here is a security decision.
PUBLIC = {
    ("GET", "/api/v1/health"): 200,
    ("GET", "/api/schema/"): 200,
    ("GET", "/api/docs/"): 200,
    ("POST", "/api/v1/auth/login"): 400,
    ("POST", "/api/v1/auth/microsoft"): 400,
    ("POST", "/api/v1/auth/refresh"): 400,
    ("POST", "/api/v1/auth/mfa/verify"): 400,
    ("POST", "/api/v1/auth/forgot-password"): 400,
    ("POST", "/api/v1/auth/reset-password"): 400,
}

PERIOD = "?from={yesterday}&to={yesterday}"
OF_TARGET = PERIOD + "&target=user:{target}"
OF_TEAM = PERIOD + "&target=team:{team}"

NEW_USER = {"email": "new@primebank.com", "first_name": "New", "last_name": "User"}
SLOT = {
    "user_id": "{target}",
    "date": "{later}",
    "planned_start": "09:00",
    "planned_end": "17:00",
}
TEMPLATE = {
    "user_id": "{target}",
    "weekday": 2,
    "start_time": "09:00",
    "end_time": "17:00",
    "valid_from": "{later}",
}
ABSENCE = {
    "user_id": "{target}",
    "type": "paid_leave",
    "start_date": "{later}",
    "end_date": "{later}",
}
LEAVE = {"type": "paid_leave", "start_date": "{later}", "end_date": "{later}"}
CONTRACT = {"user_id": "{target}", "weekly_hours": "35", "start_date": "{later}"}
CORRECTION = {
    "proposed_clock_in": "{yesterday}T08:00:00Z",
    "proposed_clock_out": "{yesterday}T16:00:00Z",
    "reason": "Oubli",
}
QUESTION = {"team": "{team}", "messages": [{"role": "user", "content": "Heures ?"}]}
PUSH = {"endpoint": "https://push.example/1", "keys": {"p256dh": "a", "auth": "b"}}

# method, path, body, then the answers in the order of ROLES
MATRIX = [
    # Users
    ("GET", "users/", None, 401, 200, 200, 200, 200),
    ("POST", "users/", NEW_USER, 401, 403, 201, 201, 201),
    ("POST", "users/", {**NEW_USER, "role": "manager"}, 401, 403, 400, 400, 201),
    ("GET", "users/{target}/", None, 401, 404, 404, 200, 200),
    ("PATCH", "users/{target}/", {"phone": "0601020304"}, 401, 404, 404, 200, 200),
    ("PATCH", "users/{target}/", {"role": "manager"}, 401, 404, 404, 400, 200),
    ("PATCH", "users/{target}/", {"email": "new@primebank.test"}, 401, 404, 404, 400, 200),
    ("PATCH", "users/{target}/", {"is_active": False}, 401, 404, 404, 400, 200),
    ("DELETE", "users/{target}/", None, 401, 403, 403, 403, 204),
    ("POST", "users/import/", None, 401, 403, 403, 403, 400),
    ("GET", "users/me/", None, 401, 200, 200, 200, 200),
    ("PATCH", "users/me/", {"phone": "0601020304"}, 401, 200, 200, 200, 200),
    # Both managers lead a team: someone else has to take it over first.
    ("DELETE", "users/me/", None, 401, 204, 400, 400, 204),
    ("GET", "users/me/preferences/", None, 401, 200, 200, 200, 200),
    ("PATCH", "users/me/preferences/", {"theme": "dark"}, 401, 200, 200, 200, 200),
    ("GET", "users/me/wallpaper/", None, 401, 404, 404, 404, 404),  # none imported yet
    ("POST", "users/me/wallpaper/", None, 401, 400, 400, 400, 400),  # no file sent
    ("DELETE", "users/me/wallpaper/", None, 401, 200, 200, 200, 200),
    # Right of access: one's own data, or anyone's for an admin. Never a manager.
    ("GET", "users/me/personal-data/", None, 401, 200, 200, 200, 200),
    ("GET", "users/{target}/personal-data/", None, 401, 403, 403, 403, 200),
    # Contracts
    ("GET", "contracts/", None, 401, 200, 200, 200, 200),
    ("GET", "contracts/{contract}/", None, 401, 404, 404, 200, 200),
    ("POST", "contracts/", CONTRACT, 401, 403, 403, 403, 201),
    # Clocks: always one's own
    ("POST", "clocks/in", {"work_mode": "office"}, 401, 201, 201, 201, 201),
    ("POST", "clocks/out", None, 401, 400, 400, 400, 400),  # no open clock
    ("GET", "clocks/me", None, 401, 200, 200, 200, 200),
    ("GET", "clocks/me/summary", None, 401, 200, 200, 200, 200),
    ("GET", "clocks/me/review", None, 401, 200, 200, 200, 200),
    ("GET", "clocks/me/current", None, 401, 200, 200, 200, 200),
    # Kiosk screen only (X-Kiosk-Key): a person, whatever their role, is never a kiosk
    ("GET", "kiosks/code", None, 401, 403, 403, 403, 403),
    ("GET", "presence", None, 401, 200, 200, 200, 200),
    ("GET", "presence/today", None, 401, 200, 200, 200, 200),
    # Teams
    ("GET", "teams/", None, 401, 200, 200, 200, 200),
    ("POST", "teams/", {"name": "New", "manager_id": "{manager}"}, 401, 403, 403, 403, 201),
    ("GET", "teams/{team}/", None, 401, 200, 404, 200, 200),
    ("PATCH", "teams/{team}/", {"name": "Renamed"}, 401, 403, 404, 200, 200),
    ("PATCH", "teams/{team}/", {"manager_id": "{other}"}, 401, 403, 404, 400, 200),
    ("DELETE", "teams/{empty_team}/", None, 401, 403, 403, 403, 204),
    ("GET", "teams/{team}/members/", None, 401, 403, 403, 200, 200),
    ("POST", "teams/{team}/members/", {"user_id": "{outsider}"}, 401, 403, 403, 201, 201),
    ("DELETE", "teams/{team}/members/{target}/", None, 401, 403, 403, 204, 204),
    # Corrections
    ("GET", "corrections/", None, 401, 200, 200, 200, 200),
    ("GET", "corrections/?scope=team", None, 401, 403, 200, 200, 200),
    ("POST", "corrections/", CORRECTION, 401, 201, 201, 201, 201),
    ("GET", "corrections/{correction}/", None, 401, 404, 404, 200, 200),
    (
        "POST",
        "corrections/{correction}/approve/",
        {"work_mode": "office"},
        *(401, 403, 404, 200, 200),
    ),
    ("POST", "corrections/{correction}/reject/", {"comment": "Non"}, 401, 403, 404, 200, 200),
    ("GET", "corrections/closing/?until={later}", None, 401, 403, 403, 403, 200),
    (
        "POST",
        "corrections/closing/remind/",
        {"manager": "{manager}", "until": "{later}"},
        *(401, 403, 403, 403, 200),
    ),
    # Schedules
    ("GET", "schedules/", None, 401, 200, 200, 200, 200),
    ("POST", "schedules/", SLOT, 401, 403, 403, 201, 201),
    ("GET", "schedules/{slot}/", None, 401, 404, 404, 200, 200),
    ("PATCH", "schedules/{slot}/", {"planned_end": "16:00"}, 401, 403, 404, 200, 200),
    ("DELETE", "schedules/{slot}/", None, 401, 403, 404, 204, 204),
    ("PATCH", "schedules/{remote_slot}/remote/", {"status": "approved"}, 401, 403, 404, 200, 200),
    # Only the person asks for, or cancels, their own remote day
    ("POST", "schedules/{slot}/remote-request/", None, 401, 404, 404, 400, 400),
    ("DELETE", "schedules/{remote_slot}/remote-request/", None, 401, 404, 404, 400, 400),
    ("GET", "schedule-templates/", None, 401, 200, 200, 200, 200),
    ("POST", "schedule-templates/", TEMPLATE, 401, 403, 403, 201, 201),
    ("GET", "schedule-templates/{template}/", None, 401, 404, 404, 200, 200),
    ("PATCH", "schedule-templates/{template}/", {"end_time": "16:00"}, 401, 403, 404, 200, 200),
    ("DELETE", "schedule-templates/{template}/", None, 401, 403, 404, 204, 204),
    # Absences
    ("GET", "absences/", None, 401, 200, 200, 200, 200),
    ("POST", "absences/", ABSENCE, 401, 403, 403, 201, 201),
    ("GET", "absences/{absence}/", None, 401, 404, 404, 200, 200),
    ("PATCH", "absences/{absence}/", {"type": "rtt"}, 401, 403, 404, 200, 200),
    ("DELETE", "absences/{absence}/", None, 401, 403, 404, 204, 204),
    # Leave requests
    ("GET", "leave-requests/", None, 401, 200, 200, 200, 200),
    ("GET", "leave-requests/?scope=team", None, 401, 403, 200, 200, 200),
    ("POST", "leave-requests/", LEAVE, 401, 201, 201, 201, 201),
    ("GET", "leave-requests/{leave}/", None, 401, 404, 404, 200, 200),
    ("POST", "leave-requests/{leave}/approve/", None, 401, 403, 404, 200, 200),
    ("POST", "leave-requests/{leave}/reject/", {"comment": "Non"}, 401, 403, 404, 200, 200),
    ("DELETE", "leave-requests/{leave}/", None, 401, 404, 404, 403, 403),  # only one's own
    # Reports: one's own hours, then someone else's, then a team's
    ("GET", "reports/employee/{target}/" + PERIOD, None, 401, 403, 403, 200, 200),
    ("GET", "reports/team/{team}/" + PERIOD, None, 401, 403, 403, 200, 200),
    ("GET", "reports/team/{team}/anomalies/", None, 401, 403, 403, 200, 200),
    ("GET", "reports/team/{team}/trends/" + PERIOD, None, 401, 403, 403, 200, 200),
    ("GET", "reports/teams-comparison/" + PERIOD, None, 401, 403, 200, 200, 200),
    ("GET", "reports/global/" + PERIOD, None, 401, 200, 200, 200, 200),
    ("GET", "reports/global/" + OF_TARGET, None, 401, 403, 403, 200, 200),
    ("GET", "reports/global/" + OF_TEAM, None, 401, 403, 403, 200, 200),
    ("GET", "reports/arrivals/" + PERIOD, None, 401, 200, 200, 200, 200),
    ("GET", "reports/arrivals/" + OF_TARGET, None, 401, 403, 403, 200, 200),
    ("GET", "reports/alerts/" + PERIOD, None, 401, 200, 200, 200, 200),
    ("GET", "reports/alerts/" + OF_TARGET, None, 401, 403, 403, 200, 200),
    ("GET", "reports/history/" + PERIOD, None, 401, 200, 200, 200, 200),
    ("GET", "reports/history/" + OF_TARGET, None, 401, 403, 403, 200, 200),
    ("GET", "reports/export/csv/" + PERIOD, None, 401, 403, 200, 200, 200),
    ("GET", "reports/export/csv/" + OF_TARGET, None, 401, 403, 403, 200, 200),
    ("GET", "reports/export/pdf/" + OF_TEAM, None, 401, 403, 403, 200, 200),
    ("GET", "reports/timesheet/?month={last_month}", None, 401, 200, 200, 200, 200),
    (
        "GET",
        "reports/timesheet/?month={last_month}&user={target}",
        None,
        *(401, 403, 403, 200, 200),
    ),
    # Account and devices: another person's session does not exist for anyone
    ("POST", "auth/logout", {"refresh": "invalid"}, 401, 400, 400, 400, 400),
    ("GET", "auth/sessions", None, 401, 200, 200, 200, 200),
    ("DELETE", "auth/sessions/others", None, 401, 200, 200, 200, 200),
    ("DELETE", "auth/sessions/{session}", None, 401, 404, 404, 404, 404),
    ("POST", "auth/change-password", None, 401, 400, 400, 400, 400),
    ("GET", "auth/mfa", None, 401, 200, 200, 200, 200),
    ("POST", "auth/mfa/setup", None, 401, 200, 200, 200, 200),
    ("POST", "auth/mfa/confirm", None, 401, 400, 400, 400, 400),
    ("POST", "auth/mfa/recovery-codes", None, 401, 400, 400, 400, 400),
    ("POST", "auth/mfa/disable", None, 401, 400, 400, 400, 400),
    # Notifications: always one's own, admins included
    ("GET", "notifications", None, 401, 200, 200, 200, 200),
    ("PATCH", "notifications/{notification}/read", None, 401, 404, 404, 404, 404),
    ("POST", "notifications/mark-all-read", None, 401, 200, 200, 200, 200),
    ("GET", "push/keys", None, 401, 200, 200, 200, 200),
    ("POST", "push/subscribe", PUSH, 401, 201, 201, 201, 201),
    ("DELETE", "push/subscribe", {"endpoint": PUSH["endpoint"]}, 401, 204, 204, 204, 204),
    # Administration
    ("POST", "admin/bootstrap", NEW_USER, 401, 403, 403, 403, 409),  # a manager exists
    ("PATCH", "admin/users/{target}/role", {"role": "manager"}, 401, 403, 403, 403, 200),
    ("PATCH", "admin/teams/{team}/manager", {"manager_id": "{other}"}, 401, 403, 403, 403, 200),
    ("GET", "audit", None, 401, 403, 403, 403, 200),
    ("GET", "system/settings", None, 401, 403, 403, 403, 200),
    ("PATCH", "system/settings", {"daily_max_hours": 9}, 401, 403, 403, 403, 200),
    # Assistant
    ("GET", "assistant/", None, 401, 403, 200, 200, 200),
    ("POST", "assistant/", QUESTION, 401, 403, 403, 200, 200),
    # Feedback
    ("GET", "feedback/", None, 401, 403, 403, 403, 200),
    ("POST", "feedback/", {"category": "idea", "message": "Bravo"}, 401, 201, 201, 201, 201),
    ("PATCH", "feedback/{feedback}/", {"status": "read"}, 401, 403, 403, 403, 200),
]

CASES = [
    pytest.param(method, path, body, role, expected, id=f"{method} {path} - {role}")
    for method, path, body, *answers in MATRIX
    for role, expected in zip(ROLES, answers, strict=True)
]


@pytest.fixture(autouse=True)
def offline_settings(settings, monkeypatch):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    settings.VAPID_PUBLIC_KEY = "public-key"
    settings.ASSISTANT_API_KEY = "test-key"
    monkeypatch.setattr(agent, "ask", lambda team, messages: {"answer": "35 h", "sources": []})


@pytest.fixture
def world():
    """One target, their team, one object of each kind that belongs to them."""
    today = timezone.localdate()
    yesterday, tomorrow = (today + datetime.timedelta(days=n) for n in (-1, 1))
    long_ago = today.replace(day=1) - datetime.timedelta(days=1)
    now = timezone.now()
    hours = {"planned_start": "09:00", "planned_end": "17:00"}

    employee, target, outsider = UserFactory(), UserFactory(), UserFactory()
    manager, other, admin = ManagerFactory(), ManagerFactory(), AdminFactory()
    AdminFactory()  # A second one: the last admin cannot delete their account.
    team = Team.objects.create(name="Support", manager=manager)
    empty_team = Team.objects.create(name="Empty", manager=manager)
    Team.objects.create(name="Finance", manager=other)
    for member in (employee, target):
        TeamMembership.objects.create(team=team, user=member, joined_at=long_ago)
    planned = {"user": target, "created_by": admin}

    return SimpleNamespace(
        employee=employee,
        target=target,
        outsider=outsider,
        manager=manager,
        other=other,
        admin=admin,
        team=team,
        empty_team=empty_team,
        yesterday=yesterday,
        last_month=f"{long_ago:%Y-%m}",
        later=today + datetime.timedelta(days=10),
        contract=WorkContract.objects.create(user=target, weekly_hours=39, start_date=yesterday),
        slot=Schedule.objects.create(date=tomorrow, **hours, **planned),
        remote_slot=Schedule.objects.create(
            date=today + datetime.timedelta(days=2),
            work_mode=WorkMode.REMOTE,
            remote_status=Schedule.RemoteStatus.PENDING,
            **hours,
            **planned,
        ),
        template=ScheduleTemplate.objects.create(
            weekday=1, start_time="09:00", end_time="17:00", valid_from=today, **planned
        ),
        absence=Absence.objects.create(
            type=Absence.Type.PAID_LEAVE, start_date=tomorrow, end_date=tomorrow, **planned
        ),
        leave=LeaveRequest.objects.create(
            requester=target,
            type=Absence.Type.RTT,
            start_date=today + datetime.timedelta(days=20),
            end_date=today + datetime.timedelta(days=21),
        ),
        correction=CorrectionRequest.objects.create(
            requester=target,
            proposed_clock_in=now - datetime.timedelta(hours=30),
            proposed_clock_out=now - datetime.timedelta(hours=26),
            reason="Oubli",
        ),
        session=Session.objects.create(user=target, device="Firefox"),
        notification=Notification.objects.create(
            user=target, type=Notification.Type.TEAM_CHANGED, title="T", body="B", dedup_key="k"
        ),
        feedback=Feedback.objects.create(author=target, category="idea", message="Bravo"),
    )


def fill(value, world):
    """Replaces {target}, {team}... by the id, or the date, of this test."""
    if isinstance(value, str) and "{" in value:
        return value.format_map(
            {key: getattr(item, "pk", item) for key, item in vars(world).items()}
        )
    if isinstance(value, dict):
        return {key: fill(item, world) for key, item in value.items()}
    if isinstance(value, list):
        return [fill(item, world) for item in value]
    return value


def client_for(user):
    client = APIClient()
    if user is not None:
        client.force_authenticate(user)
    return client


@pytest.mark.django_db
@pytest.mark.parametrize(("method", "path", "body", "role", "expected"), CASES)
def test_matrix(world, method, path, body, role, expected):
    client = client_for(getattr(world, role, None))
    send = getattr(client, method.lower())
    response = send("/api/v1/" + fill(path, world), fill(body, world), format="json")
    assert response.status_code == expected, getattr(response, "data", None)


@pytest.mark.django_db
@pytest.mark.parametrize(("route", "expected"), PUBLIC.items(), ids=lambda item: str(item))
def test_public_routes_need_no_account(route, expected):
    method, path = route
    assert getattr(APIClient(), method.lower())(path).status_code == expected


class TestNobodyDecidesForThemself:
    """A manager can be a member of the team they lead: it gives no right on themself."""

    @pytest.fixture
    def himself(self, world):
        TeamMembership.objects.create(
            team=world.team, user=world.manager, joined_at=world.yesterday
        )
        world.target = world.manager
        return world

    @pytest.mark.parametrize(
        ("path", "body"),
        [("absences/", ABSENCE), ("schedules/", SLOT), ("schedule-templates/", TEMPLATE)],
    )
    @pytest.mark.django_db
    def test_a_manager_cannot_plan_their_own_days(self, himself, path, body):
        response = client_for(himself.manager).post(
            f"/api/v1/{path}", fill(body, himself), format="json"
        )
        assert response.status_code == 403

    @pytest.mark.django_db
    def test_a_manager_cannot_change_their_own_days(self, himself):
        client = client_for(himself.manager)
        for name, path in (
            ("absence", "absences"),
            ("slot", "schedules"),
            ("template", "schedule-templates"),
        ):
            item = getattr(himself, name)
            type(item).objects.filter(pk=item.pk).update(user=himself.manager)
            url = f"/api/v1/{path}/{item.pk}/"
            assert client.get(url).status_code == 200
            assert client.patch(url, {}, format="json").status_code == 403
            assert client.delete(url).status_code == 403

    @pytest.mark.django_db
    def test_a_manager_cannot_approve_their_own_remote_day(self, himself):
        Schedule.objects.filter(pk=himself.remote_slot.pk).update(user=himself.manager)
        response = client_for(himself.manager).patch(
            f"/api/v1/schedules/{himself.remote_slot.pk}/remote/",
            {"status": "approved"},
            format="json",
        )
        assert response.status_code == 403

    @pytest.mark.django_db
    @pytest.mark.parametrize("role", ["manager", "admin"])
    @pytest.mark.parametrize("decision", ["approve", "reject"])
    def test_nobody_decides_their_own_correction(self, himself, role, decision):
        CorrectionRequest.objects.filter(pk=himself.correction.pk).update(
            requester=getattr(himself, role)
        )
        response = client_for(getattr(himself, role)).post(
            f"/api/v1/corrections/{himself.correction.pk}/{decision}/",
            {"work_mode": "office", "comment": "OK"},
            format="json",
        )
        assert response.status_code == 403

    @pytest.mark.django_db
    @pytest.mark.parametrize("role", ["manager", "admin"])
    @pytest.mark.parametrize("decision", ["approve", "reject"])
    def test_nobody_decides_their_own_leave(self, himself, role, decision):
        LeaveRequest.objects.filter(pk=himself.leave.pk).update(requester=getattr(himself, role))
        response = client_for(getattr(himself, role)).post(
            f"/api/v1/leave-requests/{himself.leave.pk}/{decision}/",
            {"comment": "OK"},
            format="json",
        )
        assert response.status_code == 403


def _routes(patterns):
    """(method, route name) of every endpoint the API serves."""
    for pattern in patterns:
        if hasattr(pattern, "url_patterns"):
            if pattern.app_name != "admin":  # Django's own site, for staff accounts only
                yield from _routes(pattern.url_patterns)
            continue
        view = getattr(pattern.callback, "cls", None)
        if view is None:  # a plain function: only the health check
            yield "GET", pattern.name
            continue
        actions = getattr(pattern.callback, "actions", None)
        for method in {"get", "post", "put", "patch", "delete"} & set(view.http_method_names):
            if method in actions if actions else hasattr(view, method):
                yield method.upper(), pattern.name


def _name(path):
    any_id = defaultdict(lambda: "00000000-0000-0000-0000-000000000000")
    return resolve(path.format_map(any_id).split("?")[0]).url_name


def test_every_route_is_in_the_matrix():
    tested = {(method, _name(f"/api/v1/{path}")) for method, path, *_ in MATRIX}
    public = {(method, _name(path)) for method, path in PUBLIC}
    served = set(_routes(get_resolver().url_patterns))

    assert served - tested - public == set(), "Route sans ligne dans MATRIX"
