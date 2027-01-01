import datetime
import threading
import uuid

import pytest
from django.db import IntegrityError, connections, transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.clocks import services as clock_services
from apps.clocks.models import Clock
from apps.corrections import services
from apps.corrections.models import CorrectionRequest
from apps.notifications.models import Notification
from apps.schedules.models import WorkMode
from apps.system.models import SystemSettings
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/corrections/"
TODAY = datetime.date.today()
HOUR = datetime.timedelta(hours=1)
WORK_MODE = WorkMode.values[0]


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def data():
    admin = AdminFactory()
    manager = ManagerFactory()
    other_manager = ManagerFactory()
    employee = UserFactory()
    outsider = UserFactory()
    support = Team.objects.create(name="Support", manager=manager)
    other = Team.objects.create(name="Other", manager=other_manager)
    TeamMembership.objects.create(team=support, user=employee, joined_at=TODAY)
    TeamMembership.objects.create(team=other, user=outsider, joined_at=TODAY)
    return {
        "admin": admin,
        "manager": manager,
        "other_manager": other_manager,
        "employee": employee,
        "outsider": outsider,
    }


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def make_clock(user, days_ago=2, hours=8, **extra):
    start = timezone.now() - datetime.timedelta(days=days_ago)
    return Clock.objects.create(
        user=user,
        clock_in=start,
        clock_out=start + datetime.timedelta(hours=hours),
        work_mode=WORK_MODE,
        **extra,
    )


def make_correction(requester, clock):
    return CorrectionRequest.objects.create(
        requester=requester,
        original_clock=clock,
        proposed_clock_in=clock.clock_in - HOUR,
        proposed_clock_out=clock.clock_out,
        reason="Oubli",
    )


def body(clock, **overrides):
    payload = {
        "original_clock_id": str(clock.id),
        "proposed_clock_in": (clock.clock_in - HOUR).isoformat(),
        "proposed_clock_out": (clock.clock_out or clock.clock_in + HOUR).isoformat(),
        "reason": "Oubli",
    }
    payload.update(overrides)
    return payload


def action_url(correction, name):
    return f"{URL}{correction.id}/{name}/"


def decided_logs(correction):
    return AuditLog.objects.filter(
        action=AuditLog.Action.CORRECTION_DECIDED, entity_id=correction.id
    )


class TestCreate:
    def test_anonymous_gets_401(self, data):
        assert APIClient().get(URL).status_code == status.HTTP_401_UNAUTHORIZED

    def test_employee_creates_pending_request(self, data):
        clock = make_clock(data["employee"])
        response = client_for(data["employee"]).post(URL, body(clock), format="json")
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["status"] == "pending"
        assert response.data["requester"]["id"] == str(data["employee"].id)

    def test_cannot_correct_someone_elses_clock(self, data):
        clock = make_clock(data["outsider"])
        response = client_for(data["employee"]).post(URL, body(clock), format="json")
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_future_departure_is_refused(self, data):
        clock = make_clock(data["employee"])
        future = (timezone.now() + datetime.timedelta(days=1)).isoformat()
        response = client_for(data["employee"]).post(
            URL, body(clock, proposed_clock_out=future), format="json"
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_departure_before_arrival_is_refused(self, data):
        clock = make_clock(data["employee"])
        response = client_for(data["employee"]).post(
            URL,
            body(clock, proposed_clock_out=(clock.clock_in - 2 * HOUR).isoformat()),
            format="json",
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_too_old_is_refused(self, data):
        clock = make_clock(data["employee"], days_ago=40)
        response = client_for(data["employee"]).post(URL, body(clock), format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.parametrize(("minutes", "expected"), [(14 * 60, 201), (14 * 60 + 1, 400)])
    def test_a_clock_lasts_14_hours_at_most(self, data, minutes, expected):
        clock = make_clock(data["employee"])
        out = clock.clock_in + datetime.timedelta(minutes=minutes)
        response = client_for(data["employee"]).post(
            URL,
            body(
                clock,
                proposed_clock_in=clock.clock_in.isoformat(),
                proposed_clock_out=out.isoformat(),
            ),
            format="json",
        )
        assert response.status_code == expected
        if expected == 400:
            assert response.data["error"]["message"] == "Un pointage dure au plus 14 heures."

    def test_the_longest_clock_follows_the_settings(self, data):
        SystemSettings.objects.update_or_create(id=1, defaults={"incomplete_after_hours": 12})
        clock = make_clock(data["employee"], hours=12)
        response = client_for(data["employee"]).post(URL, body(clock), format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_blank_reason_is_refused(self, data):
        clock = make_clock(data["employee"])
        response = client_for(data["employee"]).post(URL, body(clock, reason="   "), format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_second_pending_request_conflicts(self, data):
        clock = make_clock(data["employee"])
        make_correction(data["employee"], clock)
        response = client_for(data["employee"]).post(URL, body(clock), format="json")
        assert response.status_code == status.HTTP_409_CONFLICT

    def test_superseded_clock_conflicts(self, data):
        clock = make_clock(data["employee"], status=Clock.Status.SUPERSEDED)
        response = client_for(data["employee"]).post(URL, body(clock), format="json")
        assert response.status_code == status.HTTP_409_CONFLICT

    def test_running_clock_conflicts(self, data):
        now = timezone.now()
        clock = Clock.objects.create(
            user=data["employee"], clock_in=now - 2 * HOUR, work_mode=WORK_MODE
        )
        response = client_for(data["employee"]).post(
            URL,
            body(clock, proposed_clock_out=(now - HOUR).isoformat()),
            format="json",
        )
        assert response.status_code == status.HTTP_409_CONFLICT


class TestApprove:
    def test_employee_cannot_approve(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        response = client_for(data["employee"]).post(action_url(correction, "approve"))
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_manager_approval_replaces_the_clock(self, data):
        clock = make_clock(data["employee"])
        old_in, old_out = clock.clock_in, clock.clock_out
        correction = make_correction(data["employee"], clock)

        response = client_for(data["manager"]).post(
            action_url(correction, "approve"), {"comment": "OK"}, format="json"
        )

        assert response.status_code == status.HTTP_200_OK
        assert response.data["status"] == "approved"
        old = Clock.objects.get(pk=clock.pk)
        assert old.status == Clock.Status.SUPERSEDED
        assert (old.clock_in, old.clock_out) == (old_in, old_out)  # never edited
        new = old.replaced_by
        assert new.status == Clock.Status.ACTIVE
        assert new.clock_in == correction.proposed_clock_in
        assert new.work_mode == clock.work_mode
        correction.refresh_from_db()
        assert correction.resulting_clock_id == new.id
        assert correction.reviewer_id == data["manager"].id
        assert correction.decided_at is not None

    def test_a_request_too_long_cannot_be_approved(self, data):
        clock = make_clock(data["employee"], days_ago=4, hours=60)
        correction = make_correction(data["employee"], clock)
        response = client_for(data["manager"]).post(action_url(correction, "approve"))
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        clock.refresh_from_db()
        assert clock.status == Clock.Status.ACTIVE

    def test_only_the_new_clock_stays_active(self, data):
        clock = make_clock(data["employee"])
        correction = make_correction(data["employee"], clock)
        client_for(data["manager"]).post(action_url(correction, "approve"))
        active = Clock.objects.filter(user=data["employee"], status=Clock.Status.ACTIVE)
        assert active.count() == 1
        assert active.get().id != clock.id

    def test_approval_is_audited(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        client_for(data["manager"]).post(action_url(correction, "approve"))
        log = decided_logs(correction).get()
        assert log.actor_id == data["manager"].id
        assert log.details["decision"] == "approved"

    def test_admin_can_approve(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        response = client_for(data["admin"]).post(action_url(correction, "approve"))
        assert response.status_code == status.HTTP_200_OK

    def test_manager_outside_the_team_gets_404(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        response = client_for(data["other_manager"]).post(action_url(correction, "approve"))
        assert response.status_code == status.HTTP_404_NOT_FOUND
        correction.refresh_from_db()
        assert correction.status == CorrectionRequest.Status.PENDING

    def test_service_refuses_manager_outside_the_team(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        with pytest.raises(PermissionDenied):
            services.approve(correction_id=correction.id, reviewer=data["other_manager"])

    def test_nobody_approves_their_own_request(self, data):
        correction = make_correction(data["manager"], make_clock(data["manager"]))
        response = client_for(data["manager"]).post(action_url(correction, "approve"))
        assert response.status_code == status.HTTP_403_FORBIDDEN
        correction.refresh_from_db()
        assert correction.status == CorrectionRequest.Status.PENDING

    def test_admin_decides_a_managers_request(self, data):
        correction = make_correction(data["manager"], make_clock(data["manager"]))
        response = client_for(data["admin"]).post(action_url(correction, "approve"))
        assert response.status_code == status.HTTP_200_OK

    def test_second_approval_conflicts(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        client_for(data["manager"]).post(action_url(correction, "approve"))
        response = client_for(data["manager"]).post(action_url(correction, "approve"))
        assert response.status_code == status.HTTP_409_CONFLICT
        assert Clock.objects.filter(user=data["employee"], status="active").count() == 1

    def test_overlap_with_another_clock_is_refused(self, data):
        clock = make_clock(data["employee"])
        Clock.objects.create(
            user=data["employee"],
            clock_in=clock.clock_in - 3 * HOUR,
            clock_out=clock.clock_in - HOUR / 2,
            work_mode=WORK_MODE,
        )
        correction = make_correction(data["employee"], clock)
        response = client_for(data["manager"]).post(action_url(correction, "approve"))
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert Clock.objects.get(pk=clock.pk).status == Clock.Status.ACTIVE

    def test_forgotten_arrival_needs_a_work_mode(self, data):
        start = timezone.now() - datetime.timedelta(days=1)
        correction = CorrectionRequest.objects.create(
            requester=data["employee"],
            proposed_clock_in=start,
            proposed_clock_out=start + 8 * HOUR,
            reason="Oubli d'arrivée",
        )
        manager = client_for(data["manager"])

        refused = manager.post(action_url(correction, "approve"))
        assert refused.status_code == status.HTTP_400_BAD_REQUEST

        accepted = manager.post(
            action_url(correction, "approve"), {"work_mode": WORK_MODE}, format="json"
        )
        assert accepted.status_code == status.HTTP_200_OK
        new = Clock.objects.get(pk=accepted.data["resulting_clock"])
        assert new.replaces is None
        assert new.status == Clock.Status.ACTIVE

    def test_invalid_work_mode_is_refused(self, data):
        start = timezone.now() - datetime.timedelta(days=1)
        correction = CorrectionRequest.objects.create(
            requester=data["employee"],
            proposed_clock_in=start,
            proposed_clock_out=start + 8 * HOUR,
            reason="Oubli d'arrivée",
        )
        response = client_for(data["manager"]).post(
            action_url(correction, "approve"), {"work_mode": "nope"}, format="json"
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST


class TestReject:
    def test_comment_is_required(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        response = client_for(data["manager"]).post(
            action_url(correction, "reject"), {"comment": "  "}, format="json"
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_rejection_keeps_the_original_clock(self, data):
        clock = make_clock(data["employee"])
        correction = make_correction(data["employee"], clock)
        response = client_for(data["manager"]).post(
            action_url(correction, "reject"), {"comment": "Preuve insuffisante"}, format="json"
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data["status"] == "rejected"
        assert Clock.objects.get(pk=clock.pk).status == Clock.Status.ACTIVE
        assert Clock.objects.filter(user=data["employee"]).count() == 1
        correction.refresh_from_db()
        assert correction.resulting_clock is None
        assert decided_logs(correction).get().details["decision"] == "rejected"

    def test_nobody_rejects_their_own_request(self, data):
        correction = make_correction(data["manager"], make_clock(data["manager"]))
        response = client_for(data["manager"]).post(
            action_url(correction, "reject"), {"comment": "non"}, format="json"
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_decided_request_cannot_be_rejected(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        client_for(data["manager"]).post(action_url(correction, "approve"))
        response = client_for(data["manager"]).post(
            action_url(correction, "reject"), {"comment": "trop tard"}, format="json"
        )
        assert response.status_code == status.HTTP_409_CONFLICT


class TestVisibility:
    def test_mine_lists_only_my_requests(self, data):
        mine = make_correction(data["employee"], make_clock(data["employee"]))
        make_correction(data["outsider"], make_clock(data["outsider"]))
        response = client_for(data["employee"]).get(URL, {"scope": "mine"})
        assert [row["id"] for row in response.data["results"]] == [str(mine.id)]

    def test_team_lists_only_my_teams_requests(self, data):
        inside = make_correction(data["employee"], make_clock(data["employee"]))
        make_correction(data["outsider"], make_clock(data["outsider"]))
        response = client_for(data["manager"]).get(URL, {"scope": "team"})
        assert [row["id"] for row in response.data["results"]] == [str(inside.id)]

    def test_admin_lists_only_people_without_a_manager(self, data):
        make_correction(data["employee"], make_clock(data["employee"]))
        make_correction(data["admin"], make_clock(data["admin"]))
        alone = make_correction(data["manager"], make_clock(data["manager"]))
        response = client_for(data["admin"]).get(URL, {"scope": "team"})
        assert [row["id"] for row in response.data["results"]] == [str(alone.id)]

    def test_admin_who_leads_a_team_lists_its_requests(self, data):
        Team.objects.filter(name="Support").update(manager=data["admin"])
        inside = make_correction(data["employee"], make_clock(data["employee"]))
        make_correction(data["outsider"], make_clock(data["outsider"]))
        response = client_for(data["admin"]).get(URL, {"scope": "team"})
        assert [row["id"] for row in response.data["results"]] == [str(inside.id)]

    def test_a_manager_in_their_own_team_has_no_manager(self, data):
        team = Team.objects.get(name="Support")
        TeamMembership.objects.create(team=team, user=data["manager"], joined_at=TODAY)
        own = make_correction(data["manager"], make_clock(data["manager"]))
        response = client_for(data["admin"]).get(URL, {"scope": "team"})
        assert [row["id"] for row in response.data["results"]] == [str(own.id)]

    def test_the_list_gives_the_times_to_replace(self, data):
        clock = make_clock(data["employee"])
        make_correction(data["employee"], clock)
        row = client_for(data["manager"]).get(URL, {"scope": "team"}).data["results"][0]
        assert parse_datetime(row["original_clock_in"]) == clock.clock_in
        assert parse_datetime(row["original_clock_out"]) == clock.clock_out

    def test_a_forgotten_day_has_no_time_to_replace(self, data):
        clock = make_clock(data["employee"])
        response = client_for(data["employee"]).post(
            URL, body(clock, original_clock_id=None), format="json"
        )
        assert response.data["original_clock_in"] is None
        assert response.data["original_clock_out"] is None

    def test_status_filter(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        client_for(data["manager"]).post(action_url(correction, "approve"))
        make_correction(data["employee"], make_clock(data["employee"], days_ago=5))
        response = client_for(data["manager"]).get(URL, {"scope": "team", "status": "pending"})
        assert len(response.data["results"]) == 1

    def test_employee_cannot_list_the_team_scope(self, data):
        response = client_for(data["employee"]).get(URL, {"scope": "team"})
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_unknown_scope_is_refused(self, data):
        response = client_for(data["employee"]).get(URL, {"scope": "everything"})
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_retrieve_own_and_managed_request(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        assert client_for(data["employee"]).get(f"{URL}{correction.id}/").status_code == 200
        assert client_for(data["manager"]).get(f"{URL}{correction.id}/").status_code == 200

    def test_unrelated_user_gets_404(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        response = client_for(data["outsider"]).get(f"{URL}{correction.id}/")
        assert response.status_code == status.HTTP_404_NOT_FOUND


class TestDatabaseGuarantees:
    def test_database_blocks_self_review(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        correction.reviewer = correction.requester
        with pytest.raises(IntegrityError), transaction.atomic():
            correction.save()


class TestServiceGuards:
    """Rules the API normally stops earlier: the services must hold on their own."""

    def test_create_refuses_a_blank_reason(self, data):
        start = timezone.now() - datetime.timedelta(days=1)
        with pytest.raises(ValidationError):
            services.create_correction(
                requester=data["employee"],
                clock_in=start,
                clock_out=start + HOUR,
                reason="   ",
            )

    def test_create_with_an_unknown_clock_is_404(self, data):
        start = timezone.now() - datetime.timedelta(days=1)
        with pytest.raises(NotFound):
            services.create_correction(
                requester=data["employee"],
                clock_in=start,
                clock_out=start + HOUR,
                reason="Oubli",
                original_clock_id=uuid.uuid4(),
            )

    def test_approve_unknown_request_is_404(self, data):
        with pytest.raises(NotFound):
            services.approve(correction_id=uuid.uuid4(), reviewer=data["manager"])

    def test_reject_refuses_a_blank_comment(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        with pytest.raises(ValidationError):
            services.reject(correction_id=correction.id, reviewer=data["manager"], comment="  ")

    def test_replace_unknown_clock_is_404(self, data):
        start = timezone.now() - datetime.timedelta(days=1)
        with pytest.raises(NotFound):
            clock_services.replace_clock(
                user_id=data["employee"].id,
                clock_in=start,
                clock_out=start + HOUR,
                original_clock_id=uuid.uuid4(),
            )


class TestMisc:
    def test_str_shows_requester_and_status(self, data):
        correction = make_correction(data["employee"], make_clock(data["employee"]))
        assert "pending" in str(correction)

    def test_openapi_schema_documents_the_corrections_routes(self, data):
        response = APIClient().get("/api/schema/")
        assert response.status_code == status.HTTP_200_OK
        assert b"/api/v1/corrections/" in response.content


class TestPendingUniqueness:
    def test_database_allows_one_pending_request_per_clock(self, data):
        clock = make_clock(data["employee"])
        make_correction(data["employee"], clock)
        with pytest.raises(IntegrityError), transaction.atomic():
            make_correction(data["employee"], clock)

    def test_database_allows_a_new_request_once_the_first_is_decided(self, data):
        clock = make_clock(data["employee"])
        first = make_correction(data["employee"], clock)
        first.status = CorrectionRequest.Status.REJECTED
        first.reviewer = data["manager"]
        first.decided_at = timezone.now()
        first.save()
        make_correction(data["employee"], clock)
        assert CorrectionRequest.objects.filter(original_clock=clock).count() == 2

    def test_database_allows_several_requests_without_original_clock(self, data):
        start = timezone.now() - datetime.timedelta(days=1)
        for _ in range(2):
            CorrectionRequest.objects.create(
                requester=data["employee"],
                proposed_clock_in=start,
                proposed_clock_out=start + 8 * HOUR,
                reason="Oubli d'arrivée",
            )
        assert CorrectionRequest.objects.filter(original_clock__isnull=True).count() == 2


@pytest.mark.django_db(transaction=True)
def test_two_simultaneous_approvals_create_a_single_clock(data):
    clock = make_clock(data["employee"])
    correction = make_correction(data["employee"], clock)
    barrier = threading.Barrier(2)
    outcomes = []

    def decide(reviewer):
        try:
            barrier.wait(timeout=10)
            services.approve(correction_id=correction.id, reviewer=reviewer)
            outcomes.append("approved")
        except services.CorrectionConflict:
            outcomes.append("conflict")
        finally:
            connections.close_all()

    threads = [
        threading.Thread(target=decide, args=(reviewer,))
        for reviewer in (data["manager"], data["admin"])
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(outcomes) == ["approved", "conflict"]
    active = Clock.objects.filter(user=data["employee"], status=Clock.Status.ACTIVE)
    assert active.count() == 1


class TestNotifications:
    def submit(self, data, employee=None):
        employee = employee or data["employee"]
        clock = make_clock(employee)
        response = client_for(employee).post(URL, body(clock), format="json")
        assert response.status_code == status.HTTP_201_CREATED
        return CorrectionRequest.objects.get(pk=response.data["id"])

    def test_the_managers_are_told_of_a_new_request(self, data):
        employee = data["employee"]
        req = self.submit(data)
        note = Notification.objects.get(user=data["manager"])
        assert note.type == "correction_submitted"
        day = req.proposed_clock_in.astimezone(services.BUSINESS_TZ).strftime("%d/%m/%Y")
        assert note.body == (
            f"{employee.first_name} {employee.last_name} demande à corriger son pointage du {day}."
        )
        assert not Notification.objects.filter(user=data["other_manager"]).exists()

    def test_the_admins_are_told_when_nobody_manages_the_person(self, data):
        loner = UserFactory()
        self.submit(data, employee=loner)
        assert Notification.objects.filter(user=data["admin"], type="correction_submitted").exists()
        assert not Notification.objects.filter(user=data["manager"]).exists()

    def test_the_requester_is_told_of_an_approval(self, data):
        req = self.submit(data)
        services.approve(correction_id=req.id, reviewer=data["manager"])
        note = Notification.objects.get(user=data["employee"], type="correction_decided")
        assert note.body.endswith("a été approuvée.")

    def test_the_requester_is_told_of_a_refusal(self, data):
        req = self.submit(data)
        services.reject(correction_id=req.id, reviewer=data["manager"], comment="Parti à 16 h")
        note = Notification.objects.get(user=data["employee"], type="correction_decided")
        assert note.body.endswith("a été refusée. Motif : « Parti à 16 h »")
