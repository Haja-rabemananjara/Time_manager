"""The forgotten clock delay: past it, a clock open since the day before is incomplete."""

import pytest
from django.db import IntegrityError, transaction

from apps.system.models import SystemSettings

pytestmark = pytest.mark.django_db


def save(**values):
    SystemSettings.objects.update_or_create(id=1, defaults=values)


def test_the_default_delay_is_longer_than_the_legal_day():
    settings = SystemSettings.load()
    assert settings.incomplete_after_hours == 14
    assert settings.incomplete_after_hours > settings.daily_max_hours


@pytest.mark.parametrize("hours", [11, 25])
def test_a_delay_outside_12_to_24_hours_is_refused(hours):
    with pytest.raises(IntegrityError), transaction.atomic():
        save(incomplete_after_hours=hours)


def test_a_legal_day_is_never_taken_for_a_forgotten_clock():
    with pytest.raises(IntegrityError), transaction.atomic():
        save(daily_max_hours=12, incomplete_after_hours=12)
