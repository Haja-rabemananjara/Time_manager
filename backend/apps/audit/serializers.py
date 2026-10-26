from rest_framework import serializers

from apps.audit.models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    """One line of the audit log, as shown in the admin table."""

    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "occurred_at",
            "actor",
            "actor_name",
            "action",
            "entity_type",
            "entity_id",
            "details",
        ]
        read_only_fields = fields

    def get_actor_name(self, obj) -> str | None:
        if obj.actor is None:
            return None
        full_name = f"{obj.actor.first_name} {obj.actor.last_name}".strip()
        return full_name or obj.actor.email


class AuditLogQuerySerializer(serializers.Serializer):
    """Validates ?from=&to=&actor=&action= on GET /audit."""

    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    actor = serializers.UUIDField(required=False)
    action = serializers.ChoiceField(choices=AuditLog.Action.choices, required=False)

    def get_fields(self):
        fields = super().get_fields()
        fields["from"] = fields.pop("date_from")
        fields["to"] = fields.pop("date_to")
        return fields

    def validate(self, attrs):
        start = attrs.get("from")
        end = attrs.get("to")
        if start and end and end < start:
            raise serializers.ValidationError(
                {"to": "'to' must be on or after 'from'."},
            )
        return attrs
