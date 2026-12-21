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
