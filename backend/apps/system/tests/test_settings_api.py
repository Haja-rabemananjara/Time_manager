"""The company settings screen: admins read and change them (RH-2)."""

import pytest
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.system.models import SystemSettings
from apps.system.selectors import legal_limits
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db
URL = reverse("system-settings")


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def patch(changes, user=None):
    return client_for(user or AdminFactory()).patch(URL, changes, format="json")


def journal():
    return AuditLog.objects.filter(action=AuditLog.Action.SETTINGS_CHANGED)


class TestAccess:
    def test_anonymous_gets_401(self):
        assert APIClient().get(URL).status_code == status.HTTP_401_UNAUTHORIZED

    @pytest.mark.parametrize("factory", [UserFactory, ManagerFactory])
    def test_employees_and_managers_get_403(self, factory):
        assert client_for(factory()).get(URL).status_code == status.HTTP_403_FORBIDDEN
        assert patch({"daily_max_hours": 8}, factory()).status_code == status.HTTP_403_FORBIDDEN


class TestRead:
    def test_an_admin_reads_the_legal_defaults(self):
        response = client_for(AdminFactory()).get(URL)
        assert response.status_code == status.HTTP_200_OK
        assert response.data["daily_max_hours"] == 10
        assert response.data["weekly_rest_hours"] == 35
        assert response.data["remote_max_days_per_week"] == 3
        assert "updated_at" in response.data


class TestChange:
    def test_new_thresholds_apply_at_once_and_are_journaled(self):
        admin = AdminFactory()
        response = patch({"daily_max_hours": 8, "weekly_max_hours": 44}, admin)
        assert response.status_code == status.HTTP_200_OK
        assert response.data["daily_max_hours"] == 8
        assert legal_limits().daily_max == 8
        line = journal().get()
        assert line.actor == admin
        assert line.details == {"fields": ["daily_max_hours", "weekly_max_hours"]}

    def test_saving_the_same_values_journals_nothing(self):
        assert patch({"daily_max_hours": 10}).status_code == status.HTTP_200_OK
        assert not journal().exists()

    def test_no_remote_limit_is_allowed(self):
        response = patch({"remote_max_days_per_week": None})
        assert response.status_code == status.HTTP_200_OK
        assert SystemSettings.load().remote_max_days_per_week is None

    def test_a_value_out_of_range_is_refused_with_its_name(self):
        response = patch({"daily_max_hours": 13, "daily_rest_hours": 10})
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert response.data["error"]["message"] == "Durée maximale par jour : entre 1 et 12 h."
        assert SystemSettings.load().daily_rest_hours == 11

    def test_the_average_cannot_exceed_the_weekly_maximum(self):
        response = patch({"weekly_max_hours": 40})
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "ne peut pas dépasser" in response.data["error"]["message"]
        assert legal_limits().weekly_max == 48

    @pytest.mark.parametrize(
        ("field", "value", "message"),
        [
            ("anonymize_after_years", 6, "Conservation avant anonymisation : entre 1 et 5 ans."),
            ("incomplete_after_hours", 11, "Pointage oublié après : entre 12 et 24 h."),
            ("incomplete_after_hours", 25, "Pointage oublié après : entre 12 et 24 h."),
        ],
    )
    def test_the_ranges_of_the_database_are_checked_first(self, field, value, message):
        response = patch({field: value})
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert response.data["error"]["message"] == message

    def test_a_forgotten_clock_comes_after_the_daily_maximum(self):
        response = patch({"daily_max_hours": 12, "incomplete_after_hours": 12})
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "durée maximale par jour" in response.data["error"]["message"]
        assert legal_limits().daily_max == 10

    def test_the_saved_daily_maximum_is_checked_too(self):
        assert patch({"daily_max_hours": 12}).status_code == status.HTTP_200_OK
        response = patch({"incomplete_after_hours": 12})
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert SystemSettings.load().incomplete_after_hours == 14
