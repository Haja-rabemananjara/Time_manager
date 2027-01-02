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
    "incomplete_after_hours": (12, 24, "Pointage oublié après", "h"),
    "long_shift_warning_min": (60, 720, "Alerte de journée longue après", "min"),
    "remote_max_days_per_week": (0, 5, "Télétravail par semaine", "jours"),
    "default_first_reminder_min": (1, 120, "Premier rappel d'arrivée", "min"),
    "default_second_reminder_min": (1, 120, "Second rappel d'arrivée", "min"),
    "default_clock_out_reminder_min": (1, 120, "Rappel de départ", "min"),
    "anonymize_after_years": (1, 5, "Conservation avant anonymisation", "ans"),
}


class CompanySettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemSettings
        fields = [*RANGES, "updated_at"]
        read_only_fields = ["updated_at"]

    def validate(self, attrs):
        errors = self._out_of_range(attrs) or self._inconsistent(attrs)
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

    @staticmethod
    def _out_of_range(attrs):
        errors = {}
        for field, value in attrs.items():
            low, high, label, unit = RANGES[field]
            if value is not None and not low <= value <= high:
                errors[field] = f"{label} : entre {low} et {high} {unit}."
        return errors

    def _inconsistent(self, attrs):
        """Rules between two settings, once each one is in its range."""

        def value(field):
            return attrs.get(field, getattr(self.instance, field))

        errors = {}
        if value("weekly_average_max_hours") > value("weekly_max_hours"):
            errors["weekly_average_max_hours"] = (
                "La moyenne sur 12 semaines ne peut pas dépasser la durée maximale par semaine."
            )
        if value("incomplete_after_hours") <= value("daily_max_hours"):
            errors["incomplete_after_hours"] = (
                "Un pointage n'est oublié qu'au-delà de la durée maximale par jour."
            )
        return errors
