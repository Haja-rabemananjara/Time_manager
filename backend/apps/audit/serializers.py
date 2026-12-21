from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.audit.models import AuditLog
from apps.audit.selectors import display_name


class AuditLogSerializer(serializers.ModelSerializer):
    """One line of the audit log, as shown in the admin table."""

    actor_name = serializers.SerializerMethodField()
    names = serializers.SerializerMethodField()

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
            "names",
        ]
        read_only_fields = fields

    def get_actor_name(self, obj) -> str | None:
        if obj.actor is None:
            return None
        return display_name(obj.actor)

    @extend_schema_field(
        {
            "type": "object",
            "additionalProperties": {"type": "string"},
            "description": "Nom des personnes et équipes citées (cible et détails), par UUID.",
        }
    )
    def get_names(self, obj) -> dict[str, str]:
        known = self.context.get("names", {})
        ids = [str(obj.entity_id), *(str(value) for value in obj.details.values())]
        return {key: known[key] for key in ids if key in known}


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
