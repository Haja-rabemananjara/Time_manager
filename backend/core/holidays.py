"""French public holidays: nobody owes hours on those days.

The eleven days of article L3133-1 of the Code du travail, computed for any
year, so there is no list to update. Alsace-Moselle has two more, left out.
"""

from datetime import date, timedelta
from functools import lru_cache


def easter(year: int) -> date:
    """Easter Sunday, with the Gregorian algorithm of Meeus."""
    a, b, c = year % 19, year // 100, year % 100
    d = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    e = (32 + 2 * (b % 4) + 2 * (c // 4) - d - c % 4) % 7
    f = d + e - 7 * ((a + 11 * d + 22 * e) // 451) + 114
    return date(year, f // 31, f % 31 + 1)


@lru_cache
def public_holidays(year: int) -> dict[date, str]:
    """Name of each public holiday of the year, by date."""
    sunday = easter(year)
    return {
        date(year, 1, 1): "Jour de l'an",
        sunday + timedelta(days=1): "Lundi de Pâques",
        date(year, 5, 1): "Fête du Travail",
        date(year, 5, 8): "Victoire 1945",
        sunday + timedelta(days=39): "Ascension",
        sunday + timedelta(days=50): "Lundi de Pentecôte",
        date(year, 7, 14): "Fête nationale",
        date(year, 8, 15): "Assomption",
        date(year, 11, 1): "Toussaint",
        date(year, 11, 11): "Armistice 1918",
        date(year, 12, 25): "Noël",
    }


def holiday_name(day: date) -> str | None:
    """Name of the public holiday, None on any other day."""
    return public_holidays(day.year).get(day)


def is_workday(day: date) -> bool:
    """Monday to Friday, public holidays left out."""
    return day.weekday() < 5 and holiday_name(day) is None



def leave_days(start: date, end: date) -> int:
    """Days of paid leave a period takes, both bounds included ("jours ouvrables").

    Monday to Saturday, public holidays left out. The count starts on the first
    day that would have been worked: a weekend before the leave is free.
    """
    while start <= end and not is_workday(start):
        start += timedelta(days=1)
    days = (start + timedelta(days=offset) for offset in range((end - start).days + 1))
    return sum(day.weekday() < 6 and holiday_name(day) is None for day in days)