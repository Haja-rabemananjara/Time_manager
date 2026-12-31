"""The assistant, over real HTTP to a fake AI service on this machine.

`provider` plays the AI provider: it answers what a test scripted and keeps
every request, so a test can read exactly what would have left the bank.
"""

import datetime
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
from rest_framework.test import APIClient

from apps.absences.models import Absence
from apps.assistant import agent
from apps.audit.models import AuditLog
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.models import WorkContract
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/assistant/"
MONDAY = datetime.date(2026, 11, 2)
WEEK = {"date_from": "2026-11-02", "date_to": "2026-11-08"}


@pytest.fixture(autouse=True)
def configured(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    settings.ASSISTANT_API_KEY = "test-only"


def says(text):
    return {"role": "assistant", "content": text}


def calls(name, **arguments):
    """A tool call as Gemini sends it, with its signature."""
    function = {"name": name, "arguments": json.dumps(arguments)}
    call = {"id": "call_1", "type": "function", "function": function, "signature": "signed"}
    return {"role": "assistant", "tool_calls": [call]}


class Provider:
    def __init__(self):
        self.script = []
        self.requests = []
        self.headers = {}

    def answer(self, body, headers):
        self.requests.append(json.loads(body))
        self.headers = headers
        step = self.script.pop(0)
        if isinstance(step, int):
            return step, {"error": {"message": "broken"}}
        if "role" in step:
            return 200, {"choices": [{"message": step}]}
        return 200, step

    def tool_result(self, number=1):
        """What the tool call number `number` sent back."""
        return json.loads(self.requests[number]["messages"][-1]["content"])


@pytest.fixture
def provider(settings):
    fake = Provider()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            code, answer = fake.answer(body, self.headers)
            payload = json.dumps(answer).encode()
            self.send_response(code)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *args):
            """Quiet."""

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    settings.ASSISTANT_API_URL = f"http://127.0.0.1:{server.server_port}/v1"
    yield fake
    server.shutdown()
    server.server_close()


@pytest.fixture
def data():
    manager = ManagerFactory(first_name="Paul", last_name="Durand")
    lea = UserFactory(first_name="Léa", last_name="Martin", email="lea.martin@pb.fr")
    karim = UserFactory(first_name="Karim", last_name="Benali", email="karim.benali@pb.fr")
    team = Team.objects.create(name="Support", manager=manager)
    for user in (lea, karim):
        TeamMembership.objects.create(
            team=team, user=user, joined_at=MONDAY - datetime.timedelta(days=user is lea)
        )
        WorkContract.objects.create(user=user, start_date=MONDAY, weekly_hours=35)
    Clock.objects.create(
        user=lea,
        work_mode="office",
        clock_in=datetime.datetime.combine(MONDAY, datetime.time(9, 30), tzinfo=LOCAL_TZ),
        clock_out=datetime.datetime.combine(MONDAY, datetime.time(17, 30), tzinfo=LOCAL_TZ),
    )
    Schedule.objects.create(
        user=lea,
        created_by=manager,
        date=MONDAY,
        planned_start=datetime.time(9),
        planned_end=datetime.time(17),
        work_mode="office",
    )
    today = datetime.datetime.now(LOCAL_TZ).date()
    Absence.objects.create(
        user=karim, created_by=manager, type=Absence.Type.SICK, start_date=today, end_date=today
    )
    return {"manager": manager, "lea": lea, "karim": karim, "team": team}


def ask(user, team, *messages):
    client = APIClient()
    client.force_authenticate(user)
    roles = ("user", "assistant")
    body = [{"role": roles[n % 2], "content": text} for n, text in enumerate(messages)]
    return client.post(URL, {"team": str(team.id), "messages": body}, format="json")


class TestAccess:
    def test_status_follows_the_key(self, data, settings):
        client = APIClient()
        client.force_authenticate(data["manager"])
        assert client.get(URL).data == {"enabled": True}
        settings.ASSISTANT_API_KEY = ""
        assert client.get(URL).data == {"enabled": False}

    def test_without_a_key_the_assistant_is_off(self, data, settings, provider):
        settings.ASSISTANT_API_KEY = ""
        response = ask(data["manager"], data["team"], "Bonjour")
        assert response.status_code == 503
        assert response.data["error"]["code"] == "assistant_disabled"

    def test_an_employee_is_refused(self, data, provider):
        assert ask(data["lea"], data["team"], "Bonjour").status_code == 403

    def test_a_manager_only_asks_about_their_own_teams(self, data, provider):
        assert ask(ManagerFactory(), data["team"], "Bonjour").status_code == 403
        assert provider.requests == []
        assert not AuditLog.objects.filter(action="assistant_asked").exists()

    def test_an_admin_asks_about_any_team(self, data, provider):
        provider.script = [says("Bonjour.")]
        assert ask(AdminFactory(), data["team"], "Bonjour").status_code == 200

    def test_the_conversation_ends_with_a_question(self, data, provider):
        assert ask(data["manager"], data["team"], "Bonjour", "Oui ?").status_code == 400

    def test_questions_are_limited_per_hour(self, data, provider, monkeypatch):
        monkeypatch.setattr("apps.assistant.views.AssistantThrottle.rate", "1/hour")
        provider.script = [says("Oui.")]
        assert ask(data["manager"], data["team"], "Bonjour").status_code == 200
        response = ask(data["manager"], data["team"], "Bonjour")
        assert response.status_code == 429
        assert int(response["Retry-After"]) > 0

    def test_the_audit_line_does_not_hold_the_question(self, data, provider):
        provider.script = [says("Oui.")]
        ask(data["manager"], data["team"], "Bonjour")
        line = AuditLog.objects.get(action=AuditLog.Action.ASSISTANT_ASKED)
        assert (line.actor, line.entity_id) == (data["manager"], data["team"].id)
        assert line.details == {"scope": "team"}


class TestConversation:
    def test_reads_the_figures_then_answers_with_the_names(self, data, provider):
        provider.script = [calls("members", **WEEK), says("COLLAB_1 a fait 8 h.")]
        response = ask(data["manager"], data["team"], "Combien d'heures pour Léa Martin ?")
        assert response.data["answer"] == "Léa Martin a fait 8 h."
        assert response.data["sources"] == [
            {
                "label": "Détail par collaborateur",
                "date_from": "2026-11-02",
                "date_to": "2026-11-08",
            }
        ]
        assert provider.requests[0]["messages"][1]["content"] == "Combien d'heures pour COLLAB_1 ?"
        rows = provider.tool_result()["members"]
        lea = next(row for row in rows if row["person"] == "COLLAB_1")
        assert (lea["worked_hours"], lea["contract_hours"], lea["late_arrivals"]) == (8.0, 35.0, 1)

    def test_no_personal_data_leaves(self, data, provider):
        """Whatever is read: no name, no address, no team id, no reason of absence."""
        today = datetime.datetime.now(LOCAL_TZ).date().isoformat()
        now = {"date_from": today, "date_to": today}
        provider.script = [
            calls("indicators", **WEEK),
            calls("members", **WEEK),
            calls("alerts", **now),
            calls("history", **WEEK),
            calls("person_hours", person="COLLAB_2", **WEEK),
            says("Voilà."),
        ]
        ask(data["manager"], data["team"], "Et Karim ?", "Karim Benali va bien.", "Et Léa ?")
        assert provider.script == []
        sent = json.dumps(provider.requests, ensure_ascii=False)
        assert "revient le" in sent
        people = (data["lea"], data["karim"])
        private = [user.last_name for user in people] + [user.email for user in people]
        private += [str(user.pk) for user in people] + [str(data["team"].pk)]
        for secret in [*private, "Léa", "Karim", "sick", "maladie"]:
            assert secret not in sent, secret

    def test_the_request_to_the_service(self, data, provider, settings):
        provider.script = [calls("history", **WEEK), says("Voilà.")]
        ask(data["manager"], data["team"], "Et ?")
        first, second = provider.requests
        assert provider.headers["Authorization"] == "Bearer test-only"
        assert first["model"] == settings.ASSISTANT_MODEL
        assert {tool["function"]["name"] for tool in first["tools"]} == set(agent.TOOLS)
        # Gemini refuses a call that comes back without its signature.
        assert second["messages"][-2] == calls("history", **WEEK)
        assert second["messages"][-1]["tool_call_id"] == "call_1"

    def test_the_figures_are_those_of_the_report(self, data, provider):
        provider.script = [calls("indicators", **WEEK), says("Voilà.")]
        ask(data["manager"], data["team"], "Résumé ?")
        figures = provider.tool_result()
        client = APIClient()
        client.force_authenticate(data["manager"])
        report = client.get(
            "/api/v1/reports/global/",
            {"from": WEEK["date_from"], "to": WEEK["date_to"], "target": f"team:{data['team'].id}"},
        )
        assert [row["value"] for row in figures["indicators"]] == [
            kpi["value"] for kpi in report.data["kpis"]
        ]
        assert figures["members"] == 2
        assert figures["arrivals"] == {"tolerance": 10, "total": 1, "late": 1}

    def test_the_same_reading_is_listed_once(self, data, provider):
        provider.script = [calls("history", **WEEK), calls("history", **WEEK), says("Voilà.")]
        assert len(ask(data["manager"], data["team"], "Et ?").data["sources"]) == 1

    def test_days_of_one_person(self, data, provider):
        provider.script = [calls("person_hours", person="COLLAB_1", **WEEK), says("Voilà.")]
        ask(data["manager"], data["team"], "Et Léa ?")
        assert provider.tool_result() == {
            "person": "COLLAB_1",
            "total_hours": 8.0,
            "weeks": [{"week_start": "2026-11-02", "hours": 8.0}],
            "worked_days": [{"date": "2026-11-02", "hours": 8.0}],
        }

    @pytest.mark.parametrize(
        ("tool", "arguments", "reason"),
        [
            ("members", {"date_from": "2026-11-08", "date_to": "2026-11-02"}, "La fin doit suivre"),
            ("members", {"date_from": "hier", "date_to": "2026-11-02"}, "date"),
            ("members", {"date_from": "2026-11-02"}, "Paramètres attendus : date_from, date_to"),
            ("delete_team", {}, "Outil inconnu"),
            ("person_hours", {"person": "COLLAB_9", **WEEK}, "Code inconnu"),
            (
                "person_hours",
                {"person": "COLLAB_2", "date_from": "2026-10-01", "date_to": "2026-10-31"},
                "pas dans l'équipe",
            ),
        ],
    )
    def test_a_wrong_parameter_is_explained_to_the_model(
        self, data, provider, tool, arguments, reason
    ):
        provider.script = [calls(tool, **arguments), says("Précisez la période.")]
        assert ask(data["manager"], data["team"], "Et ?").status_code == 200
        assert reason in provider.tool_result()["error"]

    def test_an_internal_error_is_not_described_outside(self, data, provider, monkeypatch):
        def broken(*args):
            raise RuntimeError("secret of the database")

        monkeypatch.setattr("apps.assistant.tools.kpis.monthly_history", broken)
        provider.script = [calls("history", **WEEK), says("Données indisponibles.")]
        assert ask(data["manager"], data["team"], "Et ?").status_code == 200
        assert provider.tool_result() == {"error": "These figures are not available."}


class TestLimits:
    @pytest.mark.parametrize("silence", [{"role": "assistant", "content": None}, {"choices": []}])
    def test_a_refusal_is_answered_politely(self, data, provider, silence):
        provider.script = [silence]
        assert ask(data["manager"], data["team"], "?").data["answer"] == agent.REFUSED

    def test_too_many_readings(self, data, provider):
        provider.script = [calls("history", **WEEK)] * agent.MAX_TURNS
        assert ask(data["manager"], data["team"], "?").data["answer"] == agent.TOO_LONG

    def test_stops_before_nginx_gives_up(self, data, provider, monkeypatch):
        monkeypatch.setattr(agent, "DEADLINE_SECONDS", -1)
        provider.script = [calls("history", **WEEK)]
        assert ask(data["manager"], data["team"], "?").data["answer"] == agent.TOO_LONG
        assert len(provider.requests) == 1

    @pytest.mark.parametrize("script", [[401], [503, 503], [{"unexpected": True}]])
    def test_a_provider_error_is_a_503(self, data, provider, script):
        provider.script = script
        response = ask(data["manager"], data["team"], "?")
        assert response.status_code == 503
        assert response.data["error"]["code"] == "assistant_unreachable"
        assert provider.script == []

    def test_a_short_outage_is_not_seen(self, data, provider):
        provider.script = [503, says("Oui.")]
        assert ask(data["manager"], data["team"], "?").data["answer"] == "Oui."

    def test_the_quota_has_its_own_message(self, data, provider):
        provider.script = [429]
        response = ask(data["manager"], data["team"], "?")
        assert response.status_code == 503
        assert response.data["error"]["code"] == "assistant_quota_reached"

    def test_a_service_that_is_off(self, data, settings):
        settings.ASSISTANT_API_URL = "http://127.0.0.1:9/v1"
        assert ask(data["manager"], data["team"], "?").status_code == 503
