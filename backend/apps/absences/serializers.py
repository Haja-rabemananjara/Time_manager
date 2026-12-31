from rest_framework import serializers

from apps.absences.models import Absence, LeaveRequest
from apps.schedules.serializers import PlannedUserSerializer
from apps.users.models import User

HIDDEN_TYPE = "absence"


def _shown_type(viewer, type, owner_id):
    """The reason, or "absence" when this viewer must not learn it."""
    sees_reason = viewer.role == User.Role.ADMIN or viewer.pk == owner_id
    return HIDDEN_TYPE if type in Absence.SENSITIVE_TYPES and not sees_reason else type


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
        data["type"] = _shown_type(self.context["request"].user, absence.type, absence.user_id)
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


class LeaveRequestSerializer(serializers.ModelSerializer):
    requester = PlannedUserSerializer(read_only=True)
    reviewer = PlannedUserSerializer(read_only=True)
    type = serializers.CharField(
        read_only=True,
        help_text="Motif, ou « absence » quand il est caché au lecteur.",
    )

    class Meta:
        model = LeaveRequest
        fields = [
            "id",
            "requester",
            "reviewer",
            "absence",
            "type",
            "start_date",
            "end_date",
            "status",
            "created_at",
            "decided_at",
            "decision_comment",
        ]
        read_only_fields = fields

    def to_representation(self, leave):
        data = super().to_representation(leave)
        data["type"] = _shown_type(self.context["request"].user, leave.type, leave.requester_id)
        return data


class LeaveRequestCreateSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=LeaveRequest.REQUESTABLE_TYPES)
    start_date = serializers.DateField()
    end_date = serializers.DateField()

    def validate(self, attrs):
        if attrs["end_date"] < attrs["start_date"]:
            raise serializers.ValidationError(
                {"end_date": "Le dernier jour doit être le même jour ou après le premier."}
            )
        return attrs


class LeaveApproveSerializer(serializers.Serializer):
    comment = serializers.CharField(required=False, allow_blank=True, default="")


class LeaveRejectSerializer(serializers.Serializer):
    comment = serializers.CharField(
        error_messages={
            "blank": "Expliquez le refus en quelques mots.",
            "required": "Expliquez le refus en quelques mots.",
        }
    )


class LeaveRequestFilterSerializer(serializers.Serializer):
    scope = serializers.ChoiceField(
        choices=["mine", "team", "all"],
        default="mine",
        help_text=(
            "mine : mes demandes. team : celles que je dois traiter. all : toutes celles "
            "que je peux voir, les miennes comprises."
        ),
    )
    status = serializers.ChoiceField(choices=LeaveRequest.Status.choices, required=False)
