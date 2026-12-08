from apps.system.models import SystemSettings


def remote_max_days_per_week():
    """Most remote days one person may have in a week, None without a limit."""
    return SystemSettings.load().remote_max_days_per_week
