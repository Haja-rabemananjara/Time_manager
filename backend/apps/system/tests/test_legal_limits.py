"""Labour law thresholds kept in the company settings (RH-17)."""

import pytest
from django.db import IntegrityError, transaction

from apps.system.models import SystemSettings
from apps.system.selectors import LegalLimits, legal_limits

pytestmark = pytest.mark.django_db


def save(**thresholds):
    SystemSettings.objects.update_or_create(id=1, defaults=thresholds)


def test_legal_defaults_until_the_settings_are_saved():
    SystemSettings.objects.all().delete()
    assert legal_limits() == LegalLimits(
        daily_max=10, weekly_max=48, weekly_average_max=44, daily_rest=11, weekly_rest=35
    )
    assert not SystemSettings.objects.exists()


def test_reads_the_saved_thresholds():
    save(
        daily_max_hours=12,
        weekly_max_hours=46,
        weekly_average_max_hours=46,
        daily_rest_hours=9,
        weekly_rest_hours=48,
    )
    assert legal_limits() == LegalLimits(
        daily_max=12, weekly_max=46, weekly_average_max=46, daily_rest=9, weekly_rest=48
    )


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("daily_max_hours", 0),
        ("daily_max_hours", 13),
        ("weekly_max_hours", 49),
        ("weekly_average_max_hours", 47),
        ("daily_rest_hours", 8),
        ("daily_rest_hours", 25),
        ("weekly_rest_hours", 34),
        ("weekly_rest_hours", 73),
    ],
)
def test_a_threshold_outside_what_the_law_allows_is_refused(field, value):
    with pytest.raises(IntegrityError), transaction.atomic():
        save(**{field: value})


def test_the_average_cannot_exceed_the_weekly_maximum():
    with pytest.raises(IntegrityError), transaction.atomic():
        save(weekly_max_hours=40, weekly_average_max_hours=44)
