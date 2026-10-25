import uuid

from rest_framework import serializers

from apps.users.models import User

MAX_PERIOD_DAYS = 366


class ReportPeriodSerializer(serializers.Serializer):
    """Parameters ?from=YYYY-MM-DD&to=YYYY-MM-DD, inclusive."""

    def get_fields(self):
        return {"from": serializers.DateField(), "to": serializers.DateField()}

    def validate(self, attrs):
        if attrs["to"] < attrs["from"]:
            raise serializers.ValidationError({"to": "La fin doit suivre le début."})
        if (attrs["to"] - attrs["from"]).days >= MAX_PERIOD_DAYS:
            raise serializers.ValidationError({"to": "La période ne peut pas dépasser 366 jours."})
        return attrs


class ReportUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "first_name", "last_name"]
        read_only_fields = fields


class DayHoursSerializer(serializers.Serializer):
    date = serializers.DateField()
    hours = serializers.FloatField()


class WeekHoursSerializer(serializers.Serializer):
    week_start = serializers.DateField(help_text="Lundi de la semaine.")
    hours = serializers.FloatField()


class ViolationSerializer(serializers.Serializer):
    rule = serializers.CharField(help_text="Règle dépassée, par exemple daily_max_exceeded.")
    period_start = serializers.DateField()
    period_end = serializers.DateField()
    measured = serializers.FloatField(help_text="Heures mesurées.")
    limit = serializers.FloatField(help_text="Limite légale, en heures.")


class TeamViolationSerializer(ViolationSerializer):
    user = ReportUserSerializer()


class EmployeeReportSerializer(serializers.Serializer):
    user = ReportUserSerializer()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    total_hours = serializers.FloatField()
    days = DayHoursSerializer(many=True)
    weeks = WeekHoursSerializer(many=True)
    violations = ViolationSerializer(many=True)


class MemberStatsSerializer(serializers.Serializer):
    user = ReportUserSerializer()
    total_hours = serializers.FloatField()
    worked_days = serializers.IntegerField(help_text="Jours avec au moins une heure travaillée.")
    daily_avg = serializers.FloatField(help_text="Heures par jour travaillé.")
    weekly_avg = serializers.FloatField(help_text="Heures par semaine de la période.")


class TeamReportSerializer(serializers.Serializer):
    team = serializers.DictField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    daily_avg = serializers.FloatField(help_text="Moyenne des membres.")
    weekly_avg = serializers.FloatField(help_text="Moyenne des membres.")
    per_member = MemberStatsSerializer(many=True)
    violations = TeamViolationSerializer(many=True)


class GlobalReportParamsSerializer(ReportPeriodSerializer):
    """Period + ?target=team:<id> or user:<id> (defaults to oneself)."""

    TARGET_KINDS = ("team", "user")

    def get_fields(self):
        return {**super().get_fields(), "target": serializers.CharField(required=False)}

    def validate_target(self, value):
        kind, _, raw_id = value.partition(":")
        try:
            target_id = uuid.UUID(raw_id)
        except ValueError:
            target_id = None
        if kind not in self.TARGET_KINDS or target_id is None:
            raise serializers.ValidationError("Format attendu : team:<id> ou user:<id>.")
        return kind, target_id


class KpiSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    value = serializers.FloatField(allow_null=True, help_text="null = pas assez de données.")
    unit = serializers.CharField()
    trend = serializers.ChoiceField(
        choices=["up", "down", "flat"], help_text="Comparé à la période précédente."
    )


class GlobalReportSerializer(serializers.Serializer):
    target = serializers.CharField(help_text="team:<id> ou user:<id>.")
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    kpis = KpiSerializer(many=True)
