from rest_framework import serializers

from apps.absences.models import Absence
from apps.schedules.serializers import PlannedUserSerializer
from apps.users.models import User

HIDDEN_TYPE = "absence"


class AbsenceSerializer(serializers.ModelSerializer):
    user = PlannedUserSerializer(read_only=True)
    type = serializers.CharField(
        read_only=True,
        help_text="Motif, ou « absence » quand il est caché au lecteur.",
    )

    class Meta:
        model = Absence
        fields = [
            "id",
            "user",
            "type",
            "start_date",
            "end_date",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def to_representation(self, absence):
        data = super().to_representation(absence)
        viewer = self.context["request"].user
        sees_reason = viewer.role == User.Role.ADMIN or viewer.pk == absence.user_id
        if absence.type in Absence.SENSITIVE_TYPES and not sees_reason:
            data["type"] = HIDDEN_TYPE
        return data


class AbsenceWriteSerializer(serializers.ModelSerializer):
    user_id = serializers.PrimaryKeyRelatedField(
        source="user",
        queryset=User.objects.filter(is_active=True),
    )

    class Meta:
        model = Absence
        fields = ["user_id", "type", "start_date", "end_date"]

    def validate(self, attrs):
        start = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if end < start:
            raise serializers.ValidationError(
                {"end_date": "Le dernier jour doit être le même jour ou après le premier."}
            )
        return attrs
