from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.corrections.closing import undeclared_departures
from apps.reports import anomalies, kpis, selectors
from apps.reports.serializers import ReportUserSerializer
from apps.teams.models import Team
from apps.users.models import User
from core.permissions import IsManager


class AnomalySerializer(serializers.Serializer):
    kind = serializers.CharField(help_text="missing_clock_out, late_arrival ou long_day.")
    user = ReportUserSerializer()
    detail = serializers.CharField()


class UndeclaredDepartureSerializer(serializers.Serializer):
    id = serializers.CharField()
    user = ReportUserSerializer()
    clock_in = serializers.DateTimeField()


class AnomaliesReportSerializer(serializers.Serializer):
    date = serializers.DateField(help_text="Dernier jour ouvré avant aujourd'hui.")
    anomalies = AnomalySerializer(many=True)
    undeclared = UndeclaredDepartureSerializer(
        many=True,
        help_text="Départs oubliés que la personne n'a pas encore déclarés, tous jours confondus.",
    )


class TeamAnomaliesView(APIView):
    permission_classes = [IsManager]

    @extend_schema(
        tags=["Reports"],
        summary="Anomalies du dernier jour ouvré d'une équipe",
        description=(
            "Départs non pointés, arrivées tardives et journées trop longues, "
            "puis les départs oubliés qui restent à déclarer. "
            "Admin : toute équipe. Manager : ses équipes (403 sinon)."
        ),
        responses={200: AnomaliesReportSerializer, 403: None, 404: None},
    )
    def get(self, request, team_id):
        team = get_object_or_404(Team, pk=team_id)
        if request.user.role != User.Role.ADMIN and team.manager_id != request.user.id:
            raise PermissionDenied("Vous ne gérez pas cette équipe.")
        today = kpis._today()
        day = anomalies.previous_workday(today)
        members = selectors.team_members_during(team, day, day)
        current = selectors.team_members_during(team, today, today)
        report = {
            "date": day,
            "anomalies": anomalies.build(members, day),
            "undeclared": undeclared_departures(current, today),
        }
        return Response(AnomaliesReportSerializer(report).data)
