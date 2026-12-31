import datetime

import pytest
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.test import APIClient

from apps.absences import services
from apps.absences.models import Absence, LeaveRequest
from apps.audit.models import AuditLog
from apps.notifications.models import Notification
from apps.teams.models import Team, TeamMembership
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/leave-requests/"


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def people():
    today = timezone.localdate()
    admin, manager = AdminFactory(), ManagerFactory()
    employee = UserFactory(first_name="Alice", last_name="Martin")
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=employee, joined_at=today)
    return {"admin": admin, "manager": manager, "employee": employee, "alone": UserFactory()}


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def in_days(count):
    return timezone.localdate() + datetime.timedelta(days=count)


def payload(start=10, end=12, type="paid_leave"):
    return {
        "type": type,
        "start_date": in_days(start).isoformat(),
        "end_date": in_days(end).isoformat(),
    }


def ask(user, **fields):
    return client_for(user).post(URL, payload(**fields), format="json")


def make_leave(user, start=10, end=12, type="paid_leave"):
    return LeaveRequest.objects.create(
        requester=user, type=type, start_date=in_days(start), end_date=in_days(end)
    )


def decide(user, leave, decision, comment=""):
    url = f"{URL}{leave.pk}/{decision}/"
    return client_for(user).post(url, {"comment": comment}, format="json")


def message(response):
    return response.data["error"]["message"]


class TestAsk:
    def test_the_request_waits_and_the_manager_is_told(self, people):
        response = ask(people["employee"])

        assert response.status_code == 201
        assert response.data["status"] == "pending"
        assert not Absence.objects.exists()
        note = Notification.objects.get()
        assert (note.user, note.type) == (people["manager"], "leave_requested")
        start, end = (in_days(n).strftime("%d/%m/%Y") for n in (10, 12))
        assert note.body == f"Alice Martin demande un congé du {start} au {end}."

    def test_a_single_day_reads_as_one_day(self, people):
        ask(people["employee"], start=10, end=10)
        day = in_days(10).strftime("%d/%m/%Y")
        assert Notification.objects.get().body == f"Alice Martin demande un congé le {day}."

    @pytest.mark.parametrize("who", ["alone", "manager"])
    def test_without_a_manager_the_admins_are_told(self, people, who):
        ask(people[who])
        assert Notification.objects.get().user == people["admin"]

    def test_today_is_allowed_but_not_yesterday(self, people):
        assert ask(people["employee"], start=0, end=0).status_code == 201
        response = ask(people["employee"], start=-1, end=5)
        assert response.status_code == 400
        assert message(response) == "Un congé se demande à l'avance."

    @pytest.mark.parametrize(
        ("type", "start", "end", "expected"),
        [
            # Four weeks, from the Saturday before to the Sunday after.
            ("paid_leave", datetime.date(2099, 2, 28), datetime.date(2099, 3, 29), 201),
            ("paid_leave", datetime.date(2099, 3, 2), datetime.date(2099, 3, 30), 400),
            ("rtt", datetime.date(2099, 3, 2), datetime.date(2099, 3, 30), 400),
            ("family", datetime.date(2099, 3, 2), datetime.date(2099, 7, 31), 201),
            ("unpaid", datetime.date(2099, 1, 1), datetime.date(2100, 1, 1), 201),
            ("unpaid", datetime.date(2099, 1, 1), datetime.date(2100, 1, 2), 400),
        ],
    )
    def test_a_request_has_a_longest_length(self, people, type, start, end, expected):
        body = {"type": type, "start_date": start.isoformat(), "end_date": end.isoformat()}
        response = client_for(people["employee"]).post(URL, body, format="json")
        assert response.status_code == expected

    def test_a_leave_too_long_says_the_limit(self, people):
        response = ask(people["employee"], start=10, end=60)
        assert message(response) == "24 jours ouvrables (4 semaines) au plus par demande."

    def test_the_last_day_cannot_come_first(self, people):
        assert ask(people["employee"], start=12, end=10).status_code == 400

    def test_a_sick_leave_is_not_requested(self, people):
        assert ask(people["employee"], type="sick").status_code == 400

    def test_days_already_off_are_refused(self, people):
        Absence.objects.create(
            user=people["employee"],
            created_by=people["manager"],
            type="rtt",
            start_date=in_days(12),
            end_date=in_days(14),
        )
        response = ask(people["employee"])
        assert response.status_code == 409
        assert message(response) == "Une absence est déjà enregistrée sur ces dates."

    def test_days_already_requested_are_refused(self, people):
        make_leave(people["employee"], start=12, end=14)
        response = ask(people["employee"])
        assert response.status_code == 409
        assert message(response) == "Une demande est déjà en attente sur ces dates."

    def test_refused_days_can_be_requested_again(self, people):
        leave = make_leave(people["employee"])
        decide(people["manager"], leave, "reject", "Trop de monde absent")
        assert ask(people["employee"]).status_code == 201


class TestDecide:
    def test_accepting_records_the_absence_and_tells_the_person(self, people):
        leave = make_leave(people["employee"])

        response = decide(people["manager"], leave, "approve")

        assert response.status_code == 200
        absence = Absence.objects.get()
        assert absence.user == people["employee"]
        assert absence.created_by == people["manager"]
        assert (absence.start_date, absence.end_date) == (leave.start_date, leave.end_date)
        assert response.data["status"] == "approved"
        assert response.data["absence"] == absence.pk
        assert response.data["reviewer"]["id"] == str(people["manager"].pk)
        note = Notification.objects.get()
        assert (note.user, note.type) == (people["employee"], "leave_decided")
        assert "approuvée" in note.body

    def test_refusing_records_nothing_and_gives_the_reason(self, people):
        leave = make_leave(people["employee"])

        response = decide(people["manager"], leave, "reject", "Trop de monde absent")

        assert response.data["status"] == "rejected"
        assert not Absence.objects.exists()
        body = Notification.objects.get(user=people["employee"]).body
        assert "refusée" in body
        assert "Trop de monde absent" in body

    @pytest.mark.parametrize("comment", ["", "   "])
    def test_a_refusal_needs_a_reason(self, people, comment):
        leave = make_leave(people["employee"])
        response = decide(people["manager"], leave, "reject", comment)
        assert response.status_code == 400
        assert message(response) == "Expliquez le refus en quelques mots."

    @pytest.mark.parametrize("decision", ["approve", "reject"])
    def test_a_decision_is_final(self, people, decision):
        leave = make_leave(people["employee"])
        decide(people["manager"], leave, "approve")
        response = decide(people["admin"], leave, decision, "Non")
        assert response.status_code == 409
        assert Absence.objects.count() == 1

    def test_an_absence_recorded_meanwhile_blocks_the_approval(self, people):
        leave = make_leave(people["employee"])
        Absence.objects.create(
            user=people["employee"],
            created_by=people["manager"],
            type="rtt",
            start_date=leave.start_date,
            end_date=leave.start_date,
        )
        assert decide(people["manager"], leave, "approve").status_code == 409
        leave.refresh_from_db()
        assert leave.status == "pending"

    def test_the_decision_is_in_the_audit_log_without_its_reason(self, people):
        leave = make_leave(people["employee"], type="family")
        decide(people["manager"], leave, "reject", "Trop de monde absent")
        line = AuditLog.objects.get(action="leave_decided")
        assert line.actor == people["manager"]
        assert line.details == {
            "user": str(people["employee"].pk),
            "decision": "rejected",
            "start_date": leave.start_date.isoformat(),
            "end_date": leave.end_date.isoformat(),
        }

    def test_the_service_checks_the_team_by_itself(self, people):
        leave = make_leave(people["alone"])
        with pytest.raises(PermissionDenied):
            services.approve_leave(leave_id=leave.pk, reviewer=people["manager"])

    def test_deleting_the_absence_keeps_the_request(self, people):
        leave = make_leave(people["employee"])
        decide(people["manager"], leave, "approve")
        Absence.objects.get().delete()
        leave.refresh_from_db()
        assert (leave.status, leave.absence) == ("approved", None)


class TestWithdraw:
    def test_a_pending_request_can_be_withdrawn(self, people):
        leave = make_leave(people["employee"])
        assert client_for(people["employee"]).delete(f"{URL}{leave.pk}/").status_code == 204
        assert not LeaveRequest.objects.exists()

    def test_a_decided_request_stays(self, people):
        leave = make_leave(people["employee"])
        decide(people["manager"], leave, "approve")
        assert client_for(people["employee"]).delete(f"{URL}{leave.pk}/").status_code == 409

    def test_a_request_withdrawn_meanwhile_cannot_be_decided(self, people):
        leave = make_leave(people["employee"])
        leave_id = leave.pk
        leave.delete()
        with pytest.raises(NotFound):
            services.approve_leave(leave_id=leave_id, reviewer=people["manager"])


class TestRead:
    def ids(self, user, query=""):
        response = client_for(user).get(f"{URL}{query}")
        return {row["id"] for row in response.data["results"]}

    def test_each_scope_shows_its_own_requests(self, people):
        own, team, alone = (
            str(make_leave(people[who]).pk) for who in ("manager", "employee", "alone")
        )
        assert self.ids(people["manager"]) == {own}
        assert self.ids(people["manager"], "?scope=team") == {team}
        assert self.ids(people["admin"], "?scope=team") == {own, alone}
        assert self.ids(people["manager"], "?scope=all") == {own, team}
        assert self.ids(people["admin"], "?scope=all") == {own, team, alone}
        assert self.ids(people["alone"], "?scope=all") == {alone}
        
    def test_an_admin_can_still_decide_for_a_manager(self, people):
        leave = make_leave(people["employee"])
        assert decide(people["admin"], leave, "approve").status_code == 200

    def test_an_admin_finds_the_requests_of_a_team_whose_manager_left(self, people):
        leave = make_leave(people["employee"])
        people["manager"].is_active = False
        people["manager"].save()
        assert self.ids(people["admin"], "?scope=team") == {str(leave.pk)}

    def test_the_status_filters_the_list(self, people):
        done = make_leave(people["employee"], start=2, end=3)
        waiting = make_leave(people["employee"])
        decide(people["manager"], done, "approve")
        assert self.ids(people["manager"], "?scope=team&status=pending") == {str(waiting.pk)}

    @pytest.mark.parametrize(
        ("who", "shown"), [("employee", "family"), ("manager", "absence"), ("admin", "family")]
    )
    def test_a_family_leave_is_hidden_from_the_manager(self, people, who, shown):
        leave = make_leave(people["employee"], type="family")
        assert client_for(people[who]).get(f"{URL}{leave.pk}/").data["type"] == shown

    def test_a_request_reads_well_in_the_admin(self, people):
        leave = make_leave(people["employee"])
        assert "pending" in str(leave)
