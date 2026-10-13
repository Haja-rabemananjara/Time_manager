import json

from django.test import RequestFactory

from config.urls import health
from core.exceptions import _extract_message, custom_exception_handler


def test_extract_message_from_empty_dict():
    assert _extract_message({}) == "Error"


def test_extract_message_from_empty_list():
    assert _extract_message([]) == "Error"


def test_exception_handler_returns_none_for_non_api_exceptions():
    assert custom_exception_handler(ValueError("boom"), {}) is None


def test_health_endpoint_returns_ok():
    response = health(RequestFactory().get("/"))
    assert response.status_code == 200
    assert json.loads(response.content) == {"status": "ok"}
