from rest_framework import serializers

from apps.clocks.models import Clock
from apps.clocks.selectors import is_off_today
from apps.schedules.models import WorkMode

PRESENCE_STATUSES = ["office", "remote", "absent", "forgotten", "missing", "idle"]


class PresenceSerializer(serializers.Serializer):
    """One person's presence today, for the dot under their picture."""

    user_id = serializers.UUIDField()
    status = serializers.ChoiceField(choices=PRESENCE_STATUSES)
    label = serializers.CharField(help_text="Mot court, lisible par tous.")
    detail = serializers.CharField(
        allow_null=True,
        help_text="Heure et précisions, pour la personne, son manager et les admins ; sinon null.",
    )


class ClockInSerializer(serializers.Serializer):
    """Input for POST /clocks/in: a work mode, or a kiosk code that implies the office."""

    work_mode = serializers.ChoiceField(choices=WorkMode.choices, required=False)
    kiosk_code = serializers.CharField(required=False, max_length=20)

    def validate(self, attrs):
        if not attrs.get("kiosk_code") and not attrs.get("work_mode"):
            raise serializers.ValidationError({"work_mode": "Obligatoire sans code de borne."})
        return attrs


class ClockOutSerializer(serializers.Serializer):
    """Input for POST /clocks/out: an optional kiosk code."""

    kiosk_code = serializers.CharField(required=False, max_length=20)


class KioskCodeSerializer(serializers.Serializer):
    """What a kiosk screen displays: the code and the seconds before it changes."""

    code = serializers.CharField()
    expires_in = serializers.IntegerField()
    kiosk = serializers.CharField(help_text="Nom de la borne.")


class ClockSerializer(serializers.ModelSerializer):
    """Read-only representation of a clock returned by the API."""

    class Meta:
        model = Clock
        fields = [
            "id",
            "user",
            "clock_in",
            "clock_out",
            "work_mode",
            "status",
            "source",
            "clock_out_source",
        ]
        read_only_fields = fields


class ClockedInSerializer(ClockSerializer):
    """The clock just opened, and whether the day was meant to be off."""

    day_off = serializers.SerializerMethodField(
        help_text="Vrai si un congé ou une absence est enregistré aujourd'hui."
    )

    class Meta(ClockSerializer.Meta):
        fields = [*ClockSerializer.Meta.fields, "day_off"]
        read_only_fields = fields

    def get_day_off(self, clock) -> bool:
        return is_off_today(clock.user)


class ClockRangeQuerySerializer(serializers.Serializer):
    """Validates the ?from=&to= query params for /me and /me/summary."""

    date_from = serializers.DateTimeField(required=False)
    date_to = serializers.DateTimeField(required=False)

    def validate(self, attrs):
        start = attrs.get("date_from")
        end = attrs.get("date_to")
        if start and end and end <= start:
            raise serializers.ValidationError(
                {"date_to": "'date_to' must be after 'date_from'."},
            )
        return attrs


class DailyHoursSerializer(serializers.Serializer):
    """One line of the summary: hours worked on a given local day."""

    date = serializers.DateField()
    hours = serializers.FloatField()


class ClockSummarySerializer(serializers.Serializer):
    """Full summary payload for /me/summary."""

    date_from = serializers.DateTimeField()
    date_to = serializers.DateTimeField()
    total_hours = serializers.FloatField()
    days = DailyHoursSerializer(many=True)
