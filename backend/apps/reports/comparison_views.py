from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.reports import comparison
from apps.reports.serializers import ReportPeriodSerializer
from apps.teams.models import Team
from apps.users.models import User
from core.permissions import IsManager


class ThresholdsSerializer(serializers.Serializer):
    violations = serializers.IntegerField(help_text="Alerte au-dessus de ce nombre.")
    gap_hours = serializers.FloatField(
        help_text="Alerte au-delà de cet écart, en heures : 2 h par semaine écoulée."
    )
    remote_percent = serializers.FloatField(
        allow_null=True, help_text="Alerte au-dessus de cette part, null sans limite."
    )


class ComparedTeamSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class TeamIndicatorsSerializer(serializers.Serializer):
    team = ComparedTeamSerializer()
    members = serializers.IntegerField()
    violations = serializers.IntegerField(help_text="Infractions aux seuils légaux.")
    gap_hours = serializers.FloatField(
        allow_null=True, help_text="Écart moyen au contrat par personne, en heures."
    )
    remote_percent = serializers.FloatField(
        allow_null=True, help_text="Part des jours pointés en télétravail."
    )
    onsite_percent = serializers.FloatField(
        allow_null=True,
        help_text="Part des jours pointés avec un scan à une borne. null sous 5 personnes.",
    )
    alerts = serializers.ListField(
        child=serializers.CharField(), help_text="Indicateurs qui dépassent leur seuil."
    )


class TeamComparisonSerializer(serializers.Serializer):
    thresholds = ThresholdsSerializer()
    teams = TeamIndicatorsSerializer(many=True)


class TeamComparisonView(APIView):
    permission_classes = [IsManager]

    @extend_schema(
        tags=["Reports"],
        summary="Indicateurs comparés entre équipes",
        description=(
            "Dépassements légaux, écart au contrat, part de télétravail "
            "et part des jours confirmés à une borne. "
            "Admin : toutes les équipes. Manager : les siennes."
        ),
        parameters=[
            OpenApiParameter("from", OpenApiTypes.DATE, required=True, description="Premier jour."),
            OpenApiParameter(
                "to", OpenApiTypes.DATE, required=True, description="Dernier jour, inclus."
            ),
        ],
        responses={200: TeamComparisonSerializer, 400: None, 403: None},
    )
    def get(self, request):
        params = ReportPeriodSerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        teams = Team.objects.all()
        if request.user.role != User.Role.ADMIN:
            teams = teams.filter(manager=request.user)
        report = comparison.compare_teams(
            teams, params.validated_data["from"], params.validated_data["to"]
        )
        return Response(TeamComparisonSerializer(report).data)
