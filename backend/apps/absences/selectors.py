from datetime import timedelta

from apps.absences.models import Absence


def absences_on(user_ids, day):
    """The absence covering the day for each of these people, by person.

    One query whatever the number of people. The reason stays in the record:
    callers that show it to others must hide the sensitive types.
    """
    found = {}
    for absence in Absence.objects.filter(
        user_id__in=user_ids, start_date__lte=day, end_date__gte=day
    ).order_by("start_date"):
        found.setdefault(absence.user_id, absence)
    return found


def absence_labels(user, start, end, *, show_sensitive):
    """What to print on each day off of the period, by day.

    Without show_sensitive, a health or family reason reads "Absence".
    """
    labels = {}
    for absence in Absence.objects.filter(user=user, start_date__lte=end, end_date__gte=start):
        hidden = absence.type in Absence.SENSITIVE_TYPES and not show_sensitive
        day = max(absence.start_date, start)
        while day <= min(absence.end_date, end):
            labels[day] = "Absence" if hidden else absence.get_type_display()
            day += timedelta(days=1)
    return labels
