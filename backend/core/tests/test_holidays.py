from datetime import date

import pytest

from core.holidays import easter, holiday_name, is_workday, leave_days, public_holidays


@pytest.mark.parametrize(
    ("year", "expected"),
    [
        (2024, date(2024, 3, 31)),
        (2025, date(2025, 4, 20)),
        (2026, date(2026, 4, 5)),
        (2027, date(2027, 3, 28)),
        (2038, date(2038, 4, 25)),
    ],
)
def test_easter(year, expected):
    assert easter(year) == expected


def test_the_eleven_holidays_of_2026():
    assert list(public_holidays(2026)) == [
        date(2026, 1, 1),
        date(2026, 4, 6),
        date(2026, 5, 1),
        date(2026, 5, 8),
        date(2026, 5, 14),
        date(2026, 5, 25),
        date(2026, 7, 14),
        date(2026, 8, 15),
        date(2026, 11, 1),
        date(2026, 11, 11),
        date(2026, 12, 25),
    ]


def test_holiday_name():
    assert holiday_name(date(2026, 12, 25)) == "Noël"
    assert holiday_name(date(2026, 12, 24)) is None


@pytest.mark.parametrize(
    ("day", "expected"),
    [
        (date(2026, 12, 24), True),
        (date(2026, 12, 25), False),
        (date(2026, 12, 26), False),
    ],
    ids=["a thursday", "christmas", "a saturday"],
)
def test_is_workday(day, expected):
    assert is_workday(day) is expected



@pytest.mark.parametrize(
    ("start", "end", "expected"),
    [
        (date(2026, 6, 1), date(2026, 6, 28), 24),
        (date(2026, 6, 1), date(2026, 6, 5), 5),
        (date(2026, 5, 30), date(2026, 6, 6), 6),
        (date(2026, 5, 11), date(2026, 5, 17), 5),
        (date(2026, 6, 6), date(2026, 6, 7), 0),
    ],
    ids=[
        "four weeks",
        "monday to friday",
        "the weekend before is free",
        "a holiday is free",
        "only a weekend",
    ],
)
def test_leave_days(start, end, expected):
    assert leave_days(start, end) == expected