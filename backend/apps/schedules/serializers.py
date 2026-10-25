from rest_framework import serializers

from apps.schedules.models import Schedule, ScheduleTemplate
from apps.users.models import User


class PlannedUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "first_name", "last_name"]
        read_only_fields = fields


class ScheduleSerializer(serializers.ModelSerializer):
    user = PlannedUserSerializer(read_only=True)

    class Meta:
        model = Schedule
        fields = [
            "id",
            "user",
            "date",
            "planned_start",
            "planned_end",
            "type",
            "work_mode",
            "remote_status",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class ScheduleTemplateSerializer(serializers.ModelSerializer):
    user = PlannedUserSerializer(read_only=True)

    class Meta:
        model = ScheduleTemplate
        fields = [
            "id",
            "user",
            "weekday",
            "start_time",
            "end_time",
            "valid_from",
            "valid_to",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class _SlotWriteSerializer(serializers.ModelSerializer):
    user_id = serializers.PrimaryKeyRelatedField(
        source="user",
        queryset=User.objects.filter(is_active=True),
    )

    def _value(self, attrs, field):
        if field in attrs:
            return attrs[field]
        return getattr(self.instance, field, None)


class ScheduleWriteSerializer(_SlotWriteSerializer):
    class Meta:
        model = Schedule
        fields = ["user_id", "date", "planned_start", "planned_end", "type", "work_mode"]

    def validate(self, attrs):
        if self._value(attrs, "planned_end") <= self._value(attrs, "planned_start"):
            raise serializers.ValidationError({"planned_end": "La fin doit être après le début."})
        return attrs


class ScheduleTemplateWriteSerializer(_SlotWriteSerializer):
    weekday = serializers.IntegerField(min_value=1, max_value=7)

    class Meta:
        model = ScheduleTemplate
        fields = ["user_id", "weekday", "start_time", "end_time", "valid_from", "valid_to"]

    def validate(self, attrs):
        if self._value(attrs, "end_time") <= self._value(attrs, "start_time"):
            raise serializers.ValidationError({"end_time": "La fin doit être après le début."})
        valid_to = self._value(attrs, "valid_to")
        if valid_to is not None and valid_to < self._value(attrs, "valid_from"):
            raise serializers.ValidationError(
                {"valid_to": "La date de fin doit suivre la date de début."}
            )
        return attrs


class RemoteDecisionSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[Schedule.RemoteStatus.APPROVED, Schedule.RemoteStatus.REJECTED]
    )
