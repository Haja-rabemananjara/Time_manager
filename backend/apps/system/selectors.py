from dataclasses import dataclass

from apps.system.models import SystemSettings


@dataclass(frozen=True)
class LegalLimits:
    """Labour law thresholds in force, in hours."""

    daily_max: int
    weekly_max: int
    weekly_average_max: int
    daily_rest: int
    weekly_rest: int


def legal_limits() -> LegalLimits:
    """The thresholds of the company settings, the legal defaults until they are saved.

    One query, and no row is created on the way: reading never writes.
    """
    settings = SystemSettings.objects.filter(pk=1).first() or SystemSettings()
    return LegalLimits(
        daily_max=settings.daily_max_hours,
        weekly_max=settings.weekly_max_hours,
        weekly_average_max=settings.weekly_average_max_hours,
        daily_rest=settings.daily_rest_hours,
        weekly_rest=settings.weekly_rest_hours,
    )


def max_clock_hours() -> int:
    """Longest believable clock: past it, the departure counts as forgotten."""
    return SystemSettings.load().incomplete_after_hours


def remote_max_days_per_week():
    """Most remote days one person may have in a week, None without a limit."""
    return SystemSettings.load().remote_max_days_per_week
