from rest_framework import serializers

from apps.corrections.models import CorrectionRequest
from apps.users.models import User


class CorrectionPersonSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "first_name", "last_name"]
        read_only_fields = fields


class CorrectionSerializer(serializers.ModelSerializer):
    requester = CorrectionPersonSerializer(read_only=True)
    reviewer = CorrectionPersonSerializer(read_only=True)
    original_clock_in = serializers.DateTimeField(
        source="original_clock.clock_in", read_only=True, allow_null=True
    )
    original_clock_out = serializers.DateTimeField(
        source="original_clock.clock_out",
        read_only=True,
        allow_null=True,
        help_text="null : départ oublié, ou pas de pointage d'origine.",
    )

    class Meta:
        model = CorrectionRequest
        fields = [
            "id",
            "requester",
            "reviewer",
            "original_clock",
            "original_clock_in",
            "original_clock_out",
            "resulting_clock",
            "proposed_clock_in",
            "proposed_clock_out",
            "reason",
            "status",
            "created_at",
            "decided_at",
            "decision_comment",
        ]
        read_only_fields = fields


class CorrectionCreateSerializer(serializers.Serializer):
    original_clock_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        help_text="Vide en cas d'oubli d'arrivée.",
    )
    proposed_clock_in = serializers.DateTimeField(source="clock_in")
    proposed_clock_out = serializers.DateTimeField(source="clock_out")
    reason = serializers.CharField()


class ApproveSerializer(serializers.Serializer):
    comment = serializers.CharField(required=False, allow_blank=True, default="")
    work_mode = serializers.CharField(
        required=False,
        help_text="Obligatoire seulement s'il n'y a pas de pointage d'origine.",
    )


class RejectSerializer(serializers.Serializer):
    comment = serializers.CharField()
