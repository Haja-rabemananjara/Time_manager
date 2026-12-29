"""The conversation with the AI service.

It speaks the chat format of OpenAI, which Gemini, Mistral, Groq and Ollama all
accept: changing service is a matter of settings, not of code.
"""

import json
import logging
import time

import requests
from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder
from requests.adapters import HTTPAdapter
from rest_framework import status
from rest_framework.exceptions import APIException
from urllib3.util import Retry

from apps.assistant.pseudonyms import Pseudonyms
from apps.assistant.tools import TeamData, ToolInputError
from apps.reports.kpis import _today

logger = logging.getLogger(__name__)

MAX_TURNS = 8
# nginx waits 120 s for an answer: no new call after 40 s, 40 s for one call.
DEADLINE_SECONDS = 40
CALL_SECONDS = 40

REFUSED = "Je ne peux pas répondre à cette question."
TOO_LONG = "Cette question demande trop de recherches. Posez une question plus précise."

INSTRUCTIONS = """\
You are the assistant of Time Manager, the time tracking application of \
PrimeBank, a bank. You help a manager understand the working hours of one team.

Figures
- Every figure you give comes from a tool result of this conversation. Never \
estimate one, and say so when the data is missing (null means not enough data).
- "This month" or "this week" stops today. Without a period in the question, \
use the current month, and name the period in your answer.
- "Balance heures" is worked hours minus contract hours. Punctuality is the \
share of planned days with an arrival at most 10 minutes after the planned time.

People
- People are known by codes such as COLLAB_3. Write the code exactly as it is, \
alone, where the name should be: the application puts the name back. Never \
comment on the codes.
- Describe facts about hours, never a person's worth, motivation or health. Do \
not guess why someone is absent or late. Do not recommend a sanction, a \
dismissal or a pay decision: suggest a conversation, or a check of the clock-ins.
- You only see this team, and you cannot change anything. Outside working hours, \
planning and attendance, say it is not your role.

Style
- Answer in French, in plain text: short paragraphs, and "- " for lists. No \
Markdown, no headings, no tables.
- Start with the answer, then the two or three figures behind it."""


PERIOD = "Dates are YYYY-MM-DD, both included, 366 days at most."
DATES = ("date_from", "date_to")

# Name of a TeamData method -> what it is for, and its parameters.
TOOLS = {
    "indicators": (
        "Team averages: punctuality, completeness of clock-ins, hours balance and planning "
        "compliance, each with the period just before, and late arrivals.",
        DATES,
    ),
    "members": (
        "One line per person: worked hours, contract hours, gap, late arrivals, days planned "
        "on site and remote. Use it to compare or find people.",
        DATES,
    ),
    "alerts": (
        "What needs attention: working time limits exceeded, no clock-in, hours far from the "
        "contract, remote requests without an answer, returns from absence.",
        DATES,
    ),
    "history": ("The team averages month by month. Use it for a trend.", DATES),
    "person_hours": (
        "Hours of one person, by week and by day. `person` is a code.",
        ("person", *DATES),
    ),
}


def _definition(name):
    description, parameters = TOOLS[name]
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": f"{description} {PERIOD}",
            "parameters": {
                "type": "object",
                "properties": {parameter: {"type": "string"} for parameter in parameters},
                "required": list(parameters),
            },
        },
    }


class AssistantUnreachable(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "L'assistant ne répond pas. Réessayez dans un instant."
    default_code = "assistant_unreachable"


class AssistantQuotaReached(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "Le quota du service d'IA est atteint. Réessayez plus tard."
    default_code = "assistant_quota_reached"


def _complete(messages):
    """One call to the service; returns its message. Only error codes are logged."""
    retry = Retry(
        total=1, read=0, status_forcelist=[500, 502, 503], allowed_methods=None, backoff_factor=1
    )
    retry.raise_on_status = False
    with requests.Session() as session:
        session.mount(settings.ASSISTANT_API_URL, HTTPAdapter(max_retries=retry))
        try:
            response = session.post(
                f"{settings.ASSISTANT_API_URL}/chat/completions",
                headers={"Authorization": f"Bearer {settings.ASSISTANT_API_KEY}"},
                json={
                    "model": settings.ASSISTANT_MODEL,
                    "messages": messages,
                    "tools": [_definition(name) for name in TOOLS],
                },
                timeout=CALL_SECONDS,
            )
            if response.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
                logger.warning("Assistant quota reached")
                raise AssistantQuotaReached()
            response.raise_for_status()
            choices = response.json()["choices"]
            return choices[0]["message"] if choices else {}
        except (requests.RequestException, KeyError, TypeError) as exc:
            code = getattr(getattr(exc, "response", None), "status_code", None)
            logger.error("Assistant call failed: %s (%s)", type(exc).__name__, code)
            raise AssistantUnreachable() from exc


def _run(data, function):
    """Runs one tool. An unexpected error is logged here, never described outside."""
    name = function["name"]
    try:
        if name not in TOOLS:
            raise ToolInputError(f"Outil inconnu : {name}.")
        expected = TOOLS[name][1]
        try:
            arguments = json.loads(function["arguments"])
            values = [arguments[parameter] for parameter in expected]
        except (ValueError, KeyError, TypeError) as exc:
            raise ToolInputError(f"Paramètres attendus : {', '.join(expected)}.") from exc
        result = getattr(data, name)(*map(str, values))
    except ToolInputError as exc:
        result = {"error": str(exc)}
    except Exception:
        logger.exception("Assistant tool failed")
        result = {"error": "These figures are not available."}
    return json.dumps(result, cls=DjangoJSONEncoder, ensure_ascii=False)


def ask(team, messages):
    """Answers the last message; returns the text and what was read to write it."""
    pseudonyms = Pseudonyms.for_team(team)
    data = TeamData(team, pseudonyms)
    answer = _converse(data, messages)
    return {"answer": pseudonyms.reveal(answer), "sources": data.sources}


def _converse(data, messages):
    started = time.monotonic()
    conversation = [
        {"role": "system", "content": f"{INSTRUCTIONS}\n\nToday is {_today():%A %Y-%m-%d}."},
        *(
            {"role": message["role"], "content": data.pseudonyms.mask(message["content"])}
            for message in messages
        ),
    ]
    for _ in range(MAX_TURNS):
        reply = _complete(conversation)
        calls = reply.get("tool_calls")
        if not calls:
            return (reply.get("content") or "").strip() or REFUSED
        if time.monotonic() - started > DEADLINE_SECONDS:
            break
        # Sent back exactly as received: Gemini signs its calls and checks them.
        conversation.append(reply)
        conversation += [
            {
                "role": "tool",
                "tool_call_id": call["id"],
                "content": _run(data, call["function"]),
            }
            for call in calls
        ]
    return TOO_LONG
