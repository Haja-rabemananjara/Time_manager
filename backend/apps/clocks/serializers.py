from rest_framework import serializers

from apps.clocks.models import Clock
from apps.schedules.models import WorkMode


class ClockInSerializer(serializers.Serializer):
    """Input for POST /clocks/in: only the work mode is accepted."""

    work_mode = serializers.ChoiceField(choices=WorkMode.choices)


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
        ]
        read_only_fields = fields
