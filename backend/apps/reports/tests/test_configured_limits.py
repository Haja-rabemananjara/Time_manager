"""The labour law alerts follow the thresholds of the company settings (RH-17)."""

import datetime

import pytest

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports.compliance import Rule, find_violations, label
from apps.system.models import SystemSettings
from apps.users.tests.factories import UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 11, 2)


@pytest.fixture
def employee():
    return UserFactory()


def configure(**thresholds):
    SystemSettings.objects.update_or_create(id=1, defaults=thresholds)


def day(offset):
    return MONDAY + datetime.timedelta(days=offset)


def work(user, on, start, end):
    Clock.objects.create(
        user=user,
        work_mode="office",
        clock_in=datetime.datetime.combine(on, datetime.time(start), tzinfo=LOCAL_TZ),
        clock_out=datetime.datetime.combine(on, datetime.time(end), tzinfo=LOCAL_TZ),
    )


def rules(violations):
    return [v["rule"] for v in violations]


def test_a_stricter_daily_maximum_alerts_sooner(employee):
    configure(daily_max_hours=8)
    work(employee, MONDAY, 8, 17)

    violations = find_violations(employee, MONDAY, MONDAY)

    assert rules(violations) == [Rule.DAILY_MAX]
    assert violations[0]["limit"] == 8.0


def test_an_agreement_up_to_twelve_hours_silences_an_eleven_hour_day(employee):
    configure(daily_max_hours=12)
    work(employee, MONDAY, 8, 19)

    assert find_violations(employee, MONDAY, MONDAY) == []


def test_a_stricter_weekly_maximum_alerts_sooner(employee):
    configure(weekly_max_hours=40, weekly_average_max_hours=40)
    for offset in range(5):
        work(employee, day(offset), 8, 17)

    violations = find_violations(employee, MONDAY, day(6))

    weekly = [v for v in violations if v["rule"] == Rule.WEEKLY_MAX]
    assert [(v["measured"], v["limit"]) for v in weekly] == [(45.0, 40.0)]


def test_an_agreement_down_to_nine_hours_of_rest_accepts_ten(employee):
    work(employee, MONDAY, 12, 22)
    work(employee, day(1), 8, 12)
    assert rules(find_violations(employee, day(1), day(1))) == [Rule.DAILY_REST]

    configure(daily_rest_hours=9)

    assert find_violations(employee, day(1), day(1)) == []


def test_the_label_shows_the_threshold_in_force():
    violation = {"rule": Rule.DAILY_MAX, "limit": 8.0}
    assert label(violation) == "plus de 8 h travaillées dans la journée"
    average = {"rule": Rule.WEEKLY_AVERAGE, "limit": 44.0}
    assert label(average) == "plus de 44 h en moyenne sur 12 semaines"
