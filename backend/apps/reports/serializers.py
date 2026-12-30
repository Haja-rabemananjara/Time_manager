import uuid

from django.utils import timezone
from rest_framework import serializers

from apps.reports.kpis import COMPARISONS
from apps.users.models import User

MAX_PERIOD_DAYS = 366


class TimesheetParamsSerializer(serializers.Serializer):
    month = serializers.DateField(
        input_formats=["%Y-%m"],
        error_messages={"invalid": "Indiquez un mois, par exemple 2026-11."},
    )
    user = serializers.UUIDField(required=False)

    def validate_month(self, value):
        if value >= timezone.localdate().replace(day=1):
            raise serializers.ValidationError("Le relevé est disponible une fois le mois terminé.")
        return value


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
        fields = ["id", "email", "first_name", "last_name", "pole"]
        read_only_fields = fields


class DayHoursSerializer(serializers.Serializer):
    date = serializers.DateField()
    hours = serializers.FloatField()


class WeekHoursSerializer(serializers.Serializer):
    week_start = serializers.DateField(help_text="Lundi de la semaine.")
    hours = serializers.FloatField()


class PlannedSlotsSerializer(serializers.Serializer):
    weekday = serializers.IntegerField(help_text="0 = lundi, 6 = dimanche.")
    on_site = serializers.IntegerField(help_text="Créneaux sur site, télétravail refusé compris.")
    remote = serializers.IntegerField(help_text="Créneaux en télétravail.")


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
    late_count = serializers.IntegerField(help_text="Arrivées après la tolérance de ponctualité.")
    due_hours = serializers.FloatField(
        allow_null=True, help_text="Heures dues à ce jour, null sans contrat."
    )
    gap_hours = serializers.FloatField(
        allow_null=True, help_text="Travaillé moins dû, null sans contrat."
    )
    weeks = WeekHoursSerializer(
        many=True, help_text="Heures par semaine, pour éviter un appel par membre."
    )
    planned_slots = PlannedSlotsSerializer(
        many=True,
        help_text="Créneaux planifiés par jour de la semaine, pour ne pas lire le planning.",
    )


class TeamReportSerializer(serializers.Serializer):
    team = serializers.DictField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    daily_avg = serializers.FloatField(help_text="Moyenne des membres.")
    weekly_avg = serializers.FloatField(help_text="Moyenne des membres.")
    holidays = serializers.ListField(
        child=serializers.DateField(), help_text="Jours fériés de la période : rien n'est dû."
    )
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


class CompareParamsSerializer(serializers.Serializer):
    """?compare=previous (default), year (same dates a year earlier) or custom.

    custom needs ?compare_from= and ?compare_to=, any past period chosen by the user.
    """

    compare = serializers.ChoiceField(choices=COMPARISONS, default="previous")
    compare_from = serializers.DateField(required=False)
    compare_to = serializers.DateField(required=False)

    def validate(self, attrs):
        if attrs["compare"] != "custom":
            return attrs
        start, end = attrs.get("compare_from"), attrs.get("compare_to")
        if start is None or end is None:
            raise serializers.ValidationError(
                {"compare_from": "Une comparaison libre demande compare_from et compare_to."}
            )
        if end < start:
            raise serializers.ValidationError({"compare_to": "La fin doit suivre le début."})
        if (end - start).days >= MAX_PERIOD_DAYS:
            raise serializers.ValidationError(
                {"compare_to": "La période ne peut pas dépasser 366 jours."}
            )
        return attrs


class KpiSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    value = serializers.FloatField(allow_null=True, help_text="null = pas assez de données.")
    unit = serializers.CharField()
    previous = serializers.FloatField(
        allow_null=True, help_text="Valeur sur la période comparée, null sans données."
    )
    trend = serializers.ChoiceField(
        choices=["up", "down", "flat"], help_text="Comparé à la période comparée."
    )


class GlobalReportSerializer(serializers.Serializer):
    target = serializers.CharField(help_text="team:<id> ou user:<id>.")
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    compare = serializers.ChoiceField(choices=COMPARISONS)
    compare_from = serializers.DateField(help_text="Premier jour de la période comparée.")
    compare_to = serializers.DateField(help_text="Dernier jour de la période comparée.")
    kpis = KpiSerializer(many=True)


class AlertSerializer(serializers.Serializer):
    kind = serializers.CharField(help_text="Rule or alert type, e.g. daily_max_exceeded.")
    severity = serializers.ChoiceField(choices=["danger", "warning", "info"])
    user = ReportUserSerializer()
    title = serializers.CharField()
    detail = serializers.CharField()
    period_start = serializers.DateField()
    period_end = serializers.DateField()
    measured = serializers.FloatField(allow_null=True)
    limit = serializers.FloatField(allow_null=True, help_text="null when the alert has no limit.")


class AlertsReportSerializer(serializers.Serializer):
    target = serializers.CharField(help_text="team:<id> or user:<id>.")
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    alerts = AlertSerializer(many=True)


class ArrivalBucketSerializer(serializers.Serializer):
    offset = serializers.IntegerField(help_text="Minutes after the planned start (-30 to 30).")
    count = serializers.IntegerField()


class ArrivalsReportSerializer(serializers.Serializer):
    target = serializers.CharField(help_text="team:<id> ou user:<id>.")
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    tolerance = serializers.IntegerField(help_text="Minutes still counted as on time.")
    total = serializers.IntegerField(help_text="Planned and clocked days.")
    late = serializers.IntegerField(help_text="Days beyond the tolerance.")
    buckets = ArrivalBucketSerializer(many=True)


class KpiValueSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    unit = serializers.CharField()
    value = serializers.FloatField(allow_null=True, help_text="null = pas assez de données.")


class MonthKpisSerializer(serializers.Serializer):
    month = serializers.DateField(help_text="Premier jour du mois.")
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    has_data = serializers.BooleanField(help_text="Au moins un pointage dans le mois.")
    kpis = KpiValueSerializer(many=True)


class KpiHistorySerializer(serializers.Serializer):
    target = serializers.CharField(help_text="team:<id> ou user:<id>.")
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    months = MonthKpisSerializer(many=True)


class TeamTrendWeekSerializer(serializers.Serializer):
    week_start = serializers.DateField(help_text="Lundi de la semaine.")
    hidden = serializers.BooleanField(help_text="Trop peu de personnes : aucun chiffre.")
    avg_hours = serializers.FloatField(
        allow_null=True, help_text="Heures par personne ayant pointé."
    )
    violations = serializers.IntegerField(
        allow_null=True, help_text="Infractions aux seuils légaux."
    )
    gap_hours = serializers.FloatField(
        allow_null=True, help_text="Écart moyen au contrat par personne, en heures."
    )
    remote_percent = serializers.FloatField(
        allow_null=True, help_text="Part des jours pointés en télétravail."
    )
    alerts = serializers.ListField(
        child=serializers.CharField(), help_text="Indicateurs qui dépassent leur seuil."
    )


class TrendThresholdsSerializer(serializers.Serializer):
    violations = serializers.IntegerField()
    gap_hours = serializers.FloatField()
    remote_percent = serializers.FloatField(allow_null=True, help_text="null sans limite.")


class TeamTrendsSerializer(serializers.Serializer):
    team = serializers.DictField()
    min_people = serializers.IntegerField(help_text="Une semaine sous ce nombre est masquée.")
    thresholds = TrendThresholdsSerializer()
    weeks = TeamTrendWeekSerializer(many=True)
