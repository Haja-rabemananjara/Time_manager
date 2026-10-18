from rest_framework import serializers

from apps.users.models import User

MAX_PERIOD_DAYS = 366


class ReportPeriodSerializer(serializers.Serializer):
    """Paramètres ?from=AAAA-MM-JJ&to=AAAA-MM-JJ, bornes incluses."""

    def get_fields(self):
        # « from » est un mot réservé de Python : le champ est déclaré ici.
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


class EmployeeReportSerializer(serializers.Serializer):
    user = ReportUserSerializer()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    total_hours = serializers.FloatField()
    days = DayHoursSerializer(many=True)
    weeks = WeekHoursSerializer(many=True)


class MemberStatsSerializer(serializers.Serializer):
    user = ReportUserSerializer()
    total_hours = serializers.FloatField()
    daily_avg = serializers.FloatField(help_text="Heures par jour travaillé.")
    weekly_avg = serializers.FloatField(help_text="Heures par semaine de la période.")


class TeamReportSerializer(serializers.Serializer):
    team = serializers.DictField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    daily_avg = serializers.FloatField(help_text="Moyenne des membres.")
    weekly_avg = serializers.FloatField(help_text="Moyenne des membres.")
    per_member = MemberStatsSerializer(many=True)
