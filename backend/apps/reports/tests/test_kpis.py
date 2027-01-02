"""KPI calculations based on fixed datasets.

Reference week: Monday, January 5 to Friday, January 9, 2026.
35-hour contract (7 hours per day), scheduled hours 9:00 - 16:00 daily (7 hours).

    Day       Arrival  Departure  Note
    Monday    9:05     16:00      On time, complete
    Tuesday   9:20     16:00      20 min late, complete
    Wednesday 8:45     16:00      15 min early, complete
    Thursday  9:00     -          On time, incomplete time log
    Friday    -        -          Scheduled but no time logged
"""

import datetime

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.absences.models import Absence
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports import kpis
from apps.schedules.models import Schedule
from apps.users.models import WorkContract
from apps.users.tests.factories import ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 1, 5)
FRIDAY = MONDAY + datetime.timedelta(days=4)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def at(day, hour, minute=0):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=LOCAL_TZ)


def plan(user, day, kind=Schedule.Type.WORK):
    Schedule.objects.create(
        user=user,
        created_by=ManagerFactory(),
        date=day,
        planned_start=datetime.time(9, 0),
        planned_end=datetime.time(16, 0),
        type=kind,
    )


def clock(user, day, arrival, departure=None, **extra):
    return Clock.objects.create(
        user=user,
        clock_in=at(day, *arrival),
        clock_out=at(day, *departure) if departure else None,
        work_mode="office",
        **extra,
    )


@pytest.fixture
def week():
    user = UserFactory()
    WorkContract.objects.create(user=user, start_date=MONDAY, weekly_hours=35)
    for offset in range(5):
        plan(user, MONDAY + datetime.timedelta(days=offset))
    day = MONDAY
    clock(user, day, (9, 5), (16, 0))
    clock(user, day + datetime.timedelta(days=1), (9, 20), (16, 0))
    clock(user, day + datetime.timedelta(days=2), (8, 45), (16, 0))
    clock(user, day + datetime.timedelta(days=3), (9, 0), status=Clock.Status.INCOMPLETE)
    return user


def test_punctuality_rate(week):
    assert kpis.punctuality_rate(week, MONDAY, FRIDAY) == 75.0


@pytest.mark.parametrize(
    ("arrival", "rate", "late"),
    [
        ((7, 0), 100.0, 0),
        ((8, 40), 100.0, 0),
        ((9, 0), 100.0, 0),
        ((9, 10), 100.0, 0),
        ((9, 11), 0.0, 1),
    ],
)
def test_only_an_arrival_after_the_tolerance_is_not_punctual(arrival, rate, late):
    user = UserFactory()
    plan(user, MONDAY)
    clock(user, MONDAY, arrival, (16, 0))
    data = kpis.period_data([user], MONDAY, MONDAY)
    assert kpis.punctuality_rate(user, MONDAY, MONDAY) == rate
    assert kpis.late_count(data, user) == late


def test_completeness_rate(week):
    assert kpis.completeness_rate(week, MONDAY, FRIDAY) == 60.0


def test_hours_balance(week):
    assert kpis.hours_balance(week, MONDAY, FRIDAY) == -14.2


def test_planning_compliance(week):
    assert kpis.planning_compliance(week, MONDAY, FRIDAY) == 58.8


def test_an_absence_does_not_lower_planning_compliance(week):
    """The week of the file: Friday is planned but not clocked, then turns into a leave."""
    before = kpis.planning_compliance(week, MONDAY, FRIDAY)
    Absence.objects.create(
        user=week,
        created_by=week,
        type=Absence.Type.PAID_LEAVE,
        start_date=FRIDAY,
        end_date=FRIDAY,
    )
    assert before == 58.8
    assert kpis.planning_compliance(week, MONDAY, FRIDAY) == 73.5


def test_planning_compliance_stops_yesterday():
    """A perfect Monday read on Tuesday: the rest of the week is not missed yet."""
    user = UserFactory()
    for offset in range(5):
        plan(user, MONDAY + datetime.timedelta(days=offset))
    clock(user, MONDAY, (9, 0), (16, 0))
    tuesday = MONDAY + datetime.timedelta(days=1)
    assert kpis._planning_compliance(kpis.period_data([user], MONDAY, FRIDAY, tuesday), user) == 100
    assert kpis._planning_compliance(kpis.period_data([user], MONDAY, FRIDAY, MONDAY), user) is None


def test_leave_and_weekend_are_not_due():
    user = UserFactory()
    WorkContract.objects.create(user=user, start_date=MONDAY, weekly_hours=35)
    clock(user, MONDAY, (9, 0), (16, 0))
    plan(user, MONDAY + datetime.timedelta(days=1), kind=Schedule.Type.LEAVE)
    assert kpis.hours_balance(user, MONDAY, MONDAY + datetime.timedelta(days=1)) == 0.0
    saturday = MONDAY + datetime.timedelta(days=5)
    assert kpis.hours_balance(user, saturday, saturday + datetime.timedelta(days=1)) is None


def test_nothing_owed_nor_worked_gives_none_and_no_trend():
    """2 January 2027: New Year's Day, then a Saturday. Nothing to measure yet,
    so no "0 h" compared with the end of December."""
    user = UserFactory()
    WorkContract.objects.create(user=user, start_date=datetime.date(2026, 12, 1), weekly_hours=35)
    new_year, saturday = datetime.date(2027, 1, 1), datetime.date(2027, 1, 2)
    data = kpis.period_data([user], new_year, saturday, today=saturday)
    assert kpis._hours_balance(data, user) is None
    assert kpis._trend(kpis._hours_balance(data, user), -14.0) == "flat"


def test_a_public_holiday_is_neither_due_nor_planned():
    """Christmas 2026 is a Friday, planned by the usual week and not worked."""
    user = UserFactory()
    eve, christmas = datetime.date(2026, 12, 24), datetime.date(2026, 12, 25)
    WorkContract.objects.create(user=user, start_date=eve, weekly_hours=35)
    plan(user, eve)
    plan(user, christmas)
    clock(user, eve, (9, 0), (16, 0))
    after = datetime.date(2026, 12, 28)
    data = kpis.period_data([user], eve, christmas, today=after)
    assert kpis._contract_hours(data, user) == 7.0
    assert kpis._hours_balance(data, user) == 0.0
    assert kpis._completeness(data, user) == 100.0
    assert kpis._planning_compliance(data, user) == 100.0


def test_hours_worked_on_a_public_holiday_still_count():
    user = UserFactory()
    christmas = datetime.date(2026, 12, 25)
    WorkContract.objects.create(user=user, start_date=christmas, weekly_hours=35)
    clock(user, christmas, (9, 0), (12, 0))
    data = kpis.period_data([user], christmas, christmas, today=datetime.date(2026, 12, 28))
    assert kpis._hours_balance(data, user) == 3.0


def test_today_is_not_judged_on_completeness():
    user = UserFactory()
    plan(user, MONDAY)
    clock(user, MONDAY, (9, 0))
    assert kpis.completeness_rate(user, MONDAY, FRIDAY, today=MONDAY) is None


def test_only_today_is_skipped():
    user = UserFactory()
    tuesday = MONDAY + datetime.timedelta(days=1)
    plan(user, MONDAY)
    plan(user, tuesday)
    clock(user, MONDAY, (9, 0), (17, 0))
    clock(user, tuesday, (9, 0))
    assert kpis.completeness_rate(user, MONDAY, FRIDAY, today=tuesday) == 100.0


def test_no_data_gives_none():
    user = UserFactory()
    for kpi in kpis.KPI_REGISTRY.values():
        assert kpi["fn"](user, MONDAY, FRIDAY) is None


@pytest.mark.parametrize(
    ("current", "previous", "expected"),
    [(80.0, 70.0, "up"), (70.0, 80.0, "down"), (80.0, 79.8, "flat"), (80.0, None, "flat")],
)
def test_trend(current, previous, expected):
    assert kpis._trend(current, previous) == expected


def test_team_value_is_the_mean_of_members_with_data(week):
    report = kpis.global_report([week, UserFactory()], MONDAY, FRIDAY)
    punctuality = next(kpi for kpi in report if kpi["key"] == "punctuality")
    assert punctuality["value"] == 75.0
    assert punctuality["trend"] == "flat"


@pytest.mark.parametrize(
    ("compare", "start", "end", "expected"),
    [
        # A week compared with the week before.
        ("previous", MONDAY, FRIDAY, (datetime.date(2025, 12, 31), datetime.date(2026, 1, 4))),
        # The same dates one year earlier.
        ("year", MONDAY, FRIDAY, (datetime.date(2025, 1, 5), datetime.date(2025, 1, 9))),
        # 29 February does not exist the year before.
        (
            "year",
            datetime.date(2028, 2, 1),
            datetime.date(2028, 2, 29),
            (datetime.date(2027, 2, 1), datetime.date(2027, 2, 28)),
        ),
    ],
)
def test_comparison_period(compare, start, end, expected):
    assert kpis.comparison_period(start, end, compare) == expected


def test_each_kpi_carries_its_value_a_year_before(week):
    """Same week one year later: no data now, the 2026 values as comparison."""
    next_year = kpis.global_report(
        [week], datetime.date(2027, 1, 5), datetime.date(2027, 1, 9), "year"
    )
    punctuality = next(kpi for kpi in next_year if kpi["key"] == "punctuality")
    assert punctuality["value"] is None
    assert punctuality["previous"] == kpis.punctuality_rate(week, MONDAY, FRIDAY)
    assert punctuality["trend"] == "flat"


def test_explicit_bounds_replace_the_comparison_rule(week):
    """A custom comparison: the 2026 week is compared with itself here."""
    report = kpis.global_report([week], MONDAY, FRIDAY, "custom", (MONDAY, FRIDAY))
    punctuality = next(kpi for kpi in report if kpi["key"] == "punctuality")
    assert punctuality["previous"] == punctuality["value"] == 75.0


def test_a_recorded_absence_is_not_owed():
    """Paid leave is authorised, so the week owes nothing and raises no gap."""
    user = UserFactory()
    WorkContract.objects.create(user=user, start_date=MONDAY, weekly_hours=35)
    Absence.objects.create(
        user=user,
        created_by=user,
        type=Absence.Type.PAID_LEAVE,
        start_date=MONDAY,
        end_date=FRIDAY,
    )
    assert kpis.hours_balance(user, MONDAY, FRIDAY) is None


def test_days_not_yet_elapsed_are_not_due():
    """A period running into the future owes only the days already gone."""
    user = UserFactory()
    WorkContract.objects.create(user=user, start_date=MONDAY, weekly_hours=35)
    today = kpis._today()
    start = today - datetime.timedelta(days=7)
    with_future = kpis.hours_balance(user, start, today + datetime.timedelta(days=7))
    elapsed_only = kpis.hours_balance(user, start, today - datetime.timedelta(days=1))
    assert with_future == elapsed_only


def test_group_report_agrees_with_the_single_user_functions(week):
    """The grouped path must never drift from the functions the tests above pin."""
    users = [week, UserFactory()]
    for row in kpis.global_report(users, MONDAY, FRIDAY):
        single = kpis.KPI_REGISTRY[row["key"]]["fn"]
        assert row["value"] == kpis._mean(single(user, MONDAY, FRIDAY) for user in users)


def test_query_count_does_not_grow_with_the_team(week):
    """Same number of queries for one person and for five: no N+1 left."""
    team = [week, *(UserFactory() for _ in range(4))]
    with CaptureQueriesContext(connection) as alone:
        kpis.global_report([week], MONDAY, FRIDAY)
    with CaptureQueriesContext(connection) as crowd:
        kpis.global_report(team, MONDAY, FRIDAY)
    assert len(crowd) == len(alone) <= 8


def test_hours_worked_after_midnight_leave_the_period():
    """A night shift's spill belongs to the day it lands on, not to this period."""
    user = UserFactory()
    WorkContract.objects.create(user=user, start_date=MONDAY, weekly_hours=35)
    Clock.objects.create(
        user=user,
        clock_in=at(MONDAY, 22, 0),
        clock_out=at(MONDAY + datetime.timedelta(days=1), 2, 0),
        work_mode="office",
    )
    assert kpis.hours_balance(user, MONDAY, MONDAY) == -5.0
