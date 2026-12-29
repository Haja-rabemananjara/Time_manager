from types import SimpleNamespace

import pytest

from apps.reports.exports import _clock, rows


@pytest.mark.parametrize(
    ("value", "expected"),
    [(98.25, "98h15"), (8, "8h00"), (0.5, "0h30"), (7.999, "8h00"), (None, "")],
)
def test_hours_are_read_as_hours_and_minutes(value, expected):
    assert _clock(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [(2.5, "+2h30"), (-0.75, "-0h45"), (0, "0h00"), (None, "")],
)
def test_a_gap_keeps_its_sign(value, expected):
    assert _clock(value, signed=True) == expected


def member(**figures):
    user = SimpleNamespace(first_name="Awa", last_name="Diallo", get_pole_display=lambda: "")
    return {"user": user, "worked_days": 12, "late_count": 1, **figures}


def test_the_pdf_counts_in_hours_and_minutes_the_csv_in_decimals():
    figures = member(total_hours=98.25, due_hours=96.0, gap_hours=2.25)

    assert rows([figures], readable=True)[0][2:5] == ["98h15", "96h00", "+2h15"]
    assert rows([figures])[0][2:5] == ["98,25", "96,00", "2,25"]
