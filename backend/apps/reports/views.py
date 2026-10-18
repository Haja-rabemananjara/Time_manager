from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.reports import selectors
from apps.reports.serializers import (
    EmployeeReportSerializer,
    ReportPeriodSerializer,
    TeamReportSerializer,
)
from apps.schedules.selectors import can_plan
from apps.teams.models import Team
from apps.users.models import User
from core.permissions import IsManager

PERIOD_PARAMETERS = [
    OpenApiParameter("from", OpenApiTypes.DATE, required=True, description="Premier jour."),
    OpenApiParameter("to", OpenApiTypes.DATE, required=True, description="Dernier jour, inclus."),
]


def _period(request):
    params = ReportPeriodSerializer(data=request.query_params)
    params.is_valid(raise_exception=True)
    return params.validated_data["from"], params.validated_data["to"]


class EmployeeReportView(APIView):
    permission_classes = [IsManager]

    @extend_schema(
        tags=["Reports"],
        summary="Heures d'un employé par jour et par semaine",
        description="Admin : tout employé. Manager : les membres de ses équipes (403 sinon).",
        parameters=PERIOD_PARAMETERS,
        responses={200: EmployeeReportSerializer, 400: None, 403: None, 404: None},
    )
    def get(self, request, user_id):
        employee = get_object_or_404(User, pk=user_id)
        if not can_plan(request.user, employee):
            raise PermissionDenied("Cet employé n'est pas dans vos équipes.")
        date_from, date_to = _period(request)
        report = selectors.employee_hours(employee, date_from, date_to)
        return Response(EmployeeReportSerializer({"user": employee, **report}).data)


class TeamReportView(APIView):
    permission_classes = [IsManager]

    @extend_schema(
        tags=["Reports"],
        summary="Moyennes d'une équipe sur une période",
        description=(
            "Admin : toute équipe. Manager : ses équipes (403 sinon). Les membres comptés "
            "sont ceux présents dans l'équipe à un moment de la période."
        ),
        parameters=PERIOD_PARAMETERS,
        responses={200: TeamReportSerializer, 400: None, 403: None, 404: None},
    )
    def get(self, request, team_id):
        team = get_object_or_404(Team, pk=team_id)
        if request.user.role != User.Role.ADMIN and team.manager_id != request.user.id:
            raise PermissionDenied("Vous ne gérez pas cette équipe.")
        date_from, date_to = _period(request)
        report = selectors.team_hours(team, date_from, date_to)
        team_data = {"id": str(team.id), "name": team.name}
        return Response(TeamReportSerializer({"team": team_data, **report}).data)
