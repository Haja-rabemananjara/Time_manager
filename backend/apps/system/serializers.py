"""Company settings as the admin screen reads and edits them (RH-2)."""

from rest_framework import serializers

from apps.system.models import SystemSettings

# Accepted range of each editable setting, with the words an error message
# uses to name it. The legal ranges match the database constraints.
RANGES = {
    "daily_max_hours": (1, 12, "Durée maximale par jour", "h"),
    "weekly_max_hours": (1, 48, "Durée maximale par semaine", "h"),
    "weekly_average_max_hours": (1, 46, "Moyenne sur 12 semaines", "h"),
    "daily_rest_hours": (9, 24, "Repos entre deux journées", "h"),
    "weekly_rest_hours": (35, 72, "Repos hebdomadaire", "h"),
    "incomplete_after_hours": (1, 24, "Pointage oublié après", "h"),
    "long_shift_warning_min": (60, 720, "Alerte de journée longue après", "min"),
    "remote_max_days_per_week": (0, 5, "Télétravail par semaine", "jours"),
    "default_first_reminder_min": (1, 120, "Premier rappel d'arrivée", "min"),
    "default_second_reminder_min": (1, 120, "Second rappel d'arrivée", "min"),
    "default_clock_out_reminder_min": (1, 120, "Rappel de départ", "min"),
    "anonymize_after_years": (1, 10, "Conservation avant anonymisation", "ans"),
}


class CompanySettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemSettings
        fields = [*RANGES, "updated_at"]
        read_only_fields = ["updated_at"]

    def validate(self, attrs):
        errors = {}
        for field, value in attrs.items():
            low, high, label, unit = RANGES[field]
            if value is not None and not low <= value <= high:
                errors[field] = f"{label} : entre {low} et {high} {unit}."
        weekly = attrs.get("weekly_max_hours", self.instance.weekly_max_hours)
        average = attrs.get("weekly_average_max_hours", self.instance.weekly_average_max_hours)
        if not errors and average > weekly:
            errors["weekly_average_max_hours"] = (
                "La moyenne sur 12 semaines ne peut pas dépasser la durée maximale par semaine."
            )
        if errors:
            raise serializers.ValidationError(errors)
        return attrs
