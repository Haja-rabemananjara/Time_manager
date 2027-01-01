from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.reports import alerts, compliance, exports, kpis, selectors, timesheet, trends
from apps.reports.serializers import (
    AlertsReportSerializer,
    ArrivalsReportSerializer,
    CompareParamsSerializer,
    EmployeeReportSerializer,
    GlobalReportParamsSerializer,
    GlobalReportSerializer,
    KpiHistorySerializer,
    ReportPeriodSerializer,
    TeamReportSerializer,
    TeamTrendsSerializer,
    TimesheetParamsSerializer,
)
from apps.schedules.selectors import can_read_period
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
        date_from, date_to = _period(request)
        if not can_read_period(request.user, employee, date_from, date_to):
            raise PermissionDenied("Cet employé n'était pas dans vos équipes sur cette période.")
        report = selectors.employee_hours(employee, date_from, date_to)
        report["violations"] = compliance.find_violations(employee, date_from, date_to)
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
        members = [row["user"] for row in report["per_member"]]
        grouped = compliance.find_violations_bulk(members, date_from, date_to)
        report["violations"] = [
            {"user": member, **violation} for member in members for violation in grouped[member.pk]
        ]
        team_data = {"id": str(team.id), "name": team.name}

        return Response(TeamReportSerializer({"team": team_data, **report}).data)


class TeamTrendsView(APIView):
    permission_classes = [IsManager]

    @extend_schema(
        tags=["Reports"],
        summary="Tendances d'une équipe, semaine par semaine",
        description=(
            "Moyennes de l'équipe, jamais de donnée par personne. Seules les semaines "
            "terminées sont rendues, et celles où trop peu de personnes ont pointé sont "
            "masquées. Admin : toute équipe. Manager : ses équipes (403 sinon)."
        ),
        parameters=PERIOD_PARAMETERS,
        responses={200: TeamTrendsSerializer, 400: None, 403: None, 404: None},
    )
    def get(self, request, team_id):
        team = get_object_or_404(Team, pk=team_id)
        if request.user.role != User.Role.ADMIN and team.manager_id != request.user.id:
            raise PermissionDenied("Vous ne gérez pas cette équipe.")
        return Response(TeamTrendsSerializer(trends.team_trends(team, *_period(request))).data)


TARGET_PARAMETERS = [
    *PERIOD_PARAMETERS,
    OpenApiParameter(
        "target",
        OpenApiTypes.STR,
        required=False,
        description="team:<uuid> ou user:<uuid>. Par défaut : soi-même.",
    ),
]


def _target_users(request):
    """Period and people of ?target=, with the same access rules as the global report."""
    params = GlobalReportParamsSerializer(data=request.query_params)
    params.is_valid(raise_exception=True)
    date_from, date_to = params.validated_data["from"], params.validated_data["to"]
    kind, target_id = params.validated_data.get("target", ("user", request.user.id))

    if kind == "team":
        team = get_object_or_404(Team, pk=target_id)
        if request.user.role != User.Role.ADMIN and team.manager_id != request.user.id:
            raise PermissionDenied("Vous ne gérez pas cette équipe.")
        users = selectors.team_members_during(team, date_from, date_to)
    else:
        employee = get_object_or_404(User, pk=target_id)
        if employee != request.user and not can_read_period(
            request.user, employee, date_from, date_to
        ):
            raise PermissionDenied("Cet employé n'était pas dans vos équipes sur cette période.")
        users = [employee]
    return f"{kind}:{target_id}", date_from, date_to, users


class GlobalReportView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Reports"],
        summary="Rapport global : liste des KPI d'un employé ou d'une équipe",
        description=(
            "Sans target : ses propres KPI. user:<id> : soi-même, ou un membre de ses "
            "équipes pour un manager (tout employé pour un admin). team:<id> : une équipe "
            "qu'on gère (toute équipe pour un admin). Les KPI viennent de KPI_REGISTRY."
        ),
        parameters=[
            *PERIOD_PARAMETERS,
            OpenApiParameter(
                "target",
                OpenApiTypes.STR,
                required=False,
                description="team:<uuid> ou user:<uuid>. Par défaut : soi-même.",
            ),
            OpenApiParameter(
                "compare",
                OpenApiTypes.STR,
                required=False,
                enum=["previous", "year", "custom"],
                description=(
                    "previous : période précédente (défaut). year : mêmes dates à N-1. "
                    "custom : la période donnée par compare_from et compare_to."
                ),
            ),
            OpenApiParameter("compare_from", OpenApiTypes.DATE, required=False),
            OpenApiParameter("compare_to", OpenApiTypes.DATE, required=False),
        ],
        responses={200: GlobalReportSerializer, 400: None, 403: None, 404: None},
    )
    def get(self, request):
        target, date_from, date_to, users = _target_users(request)
        params = CompareParamsSerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        compare = params.validated_data["compare"]
        if compare == "custom":
            compare_from = params.validated_data["compare_from"]
            compare_to = params.validated_data["compare_to"]
        else:
            compare_from, compare_to = kpis.comparison_period(date_from, date_to, compare)
        report = {
            "target": target,
            "date_from": date_from,
            "date_to": date_to,
            "compare": compare,
            "compare_from": compare_from,
            "compare_to": compare_to,
            "kpis": kpis.global_report(
                users, date_from, date_to, compare, (compare_from, compare_to)
            ),
        }
        return Response(GlobalReportSerializer(report).data)


class AlertsView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Reports"],
        summary="Ce qu'il faut regarder : dépassements, écarts au contrat, retours, oublis",
        description=(
            "Mêmes cibles et mêmes droits que le rapport global. Les dépassements légaux "
            "viennent des mêmes règles que les e-mails de conformité, et les écarts au "
            "contrat des mêmes nombres que le KPI Balance heures : l'écran ne peut pas "
            "contredire la boîte mail. Les demandes de télétravail en retard sont "
            "déduites à la lecture, jamais stockées."
        ),
        parameters=TARGET_PARAMETERS,
        responses={200: AlertsReportSerializer, 400: None, 403: None, 404: None},
    )
    def get(self, request):
        target, date_from, date_to, users = _target_users(request)
        report = {
            "target": target,
            "date_from": date_from,
            "date_to": date_to,
            "alerts": alerts.build(users, date_from, date_to),
        }
        return Response(AlertsReportSerializer(report).data)


class ArrivalsReportView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Reports"],
        summary="Heures d'arrivée : écart à l'heure prévue, par tranches de 5 min",
        description=(
            "Mêmes cibles et mêmes droits que le rapport global. Un jour compte s'il est "
            "planifié et pointé ; l'écart est plafonné à ±30 min."
        ),
        parameters=TARGET_PARAMETERS,
        responses={200: ArrivalsReportSerializer, 400: None, 403: None, 404: None},
    )
    def get(self, request):
        target, date_from, date_to, users = _target_users(request)
        report = {
            "target": target,
            "date_from": date_from,
            "date_to": date_to,
            **kpis.arrivals_histogram(users, date_from, date_to),
        }
        return Response(ArrivalsReportSerializer(report).data)


class KpiHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Reports"],
        summary="KPI mois par mois sur une période (366 jours au plus)",
        description=(
            "Mêmes cibles et mêmes droits que le rapport global. Le premier et le "
            "dernier mois sont coupés aux bornes de la période."
        ),
        parameters=TARGET_PARAMETERS,
        responses={200: KpiHistorySerializer, 400: None, 403: None, 404: None},
    )
    def get(self, request):
        target, date_from, date_to, users = _target_users(request)
        history = {
            "target": target,
            "date_from": date_from,
            "date_to": date_to,
            "months": kpis.monthly_history(users, date_from, date_to),
        }
        return Response(KpiHistorySerializer(history).data)


EXPORT_TYPES = {"csv": "text/csv; charset=utf-8", "pdf": "application/pdf"}


def _export_subject(scope, target_id):
    """Who the file is about, printed under the PDF title."""
    if scope == "team":
        return f"Équipe {Team.objects.get(pk=target_id).name}"
    person = User.objects.get(pk=target_id)
    return f"{person.first_name} {person.last_name}".strip()


class ExportReportView(APIView):
    permission_classes = [IsManager]

    @extend_schema(
        tags=["Reports"],
        summary="Export des heures en CSV ou en PDF",
        description=(
            "Une ligne par collaborateur : heures réalisées, dues, écart, jours travaillés, "
            "retards. Mêmes droits que le rapport global. Chaque export est journalisé."
        ),
        parameters=TARGET_PARAMETERS,
        responses={
            (200, "text/csv"): OpenApiTypes.BINARY,
            (200, "application/pdf"): OpenApiTypes.BINARY,
        },
    )
    def get(self, request, file_format):
        target, date_from, date_to, users = _target_users(request)
        per_member = selectors.members_stats(list(users), date_from, date_to)
        scope, target_id = target.split(":")
        if file_format == "csv":
            content = exports.to_csv(per_member)
        else:
            subject = _export_subject(scope, target_id)
            content = exports.to_pdf(per_member, date_from, date_to, subject)

        record(
            actor=request.user,
            action=AuditLog.Action.DATA_EXPORTED,
            entity_type="Report",
            entity_id=target_id,
            details={
                "format": file_format,
                "scope": scope,
                "from": date_from.isoformat(),
                "to": date_to.isoformat(),
            },
        )
        response = HttpResponse(content, content_type=EXPORT_TYPES[file_format])
        response["Content-Disposition"] = (
            f'attachment; filename="rapport-{date_from}-{date_to}.{file_format}"'
        )
        return response


class TimesheetView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Reports"],
        summary="Relevé mensuel des heures d'une personne, en PDF",
        description=(
            "Sans user : le sien. user=<id> : un membre de ses équipes pour un manager, "
            "toute personne pour un admin. Seulement pour un mois terminé. Un motif de "
            "santé ou familial est caché au manager. Le relevé d'une autre personne est "
            "journalisé."
        ),
        parameters=[
            OpenApiParameter("month", OpenApiTypes.STR, required=True, description="AAAA-MM"),
            OpenApiParameter("user", OpenApiTypes.UUID, required=False),
        ],
        responses={(200, "application/pdf"): OpenApiTypes.BINARY},
    )
    def get(self, request):
        params = TimesheetParamsSerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        month = params.validated_data["month"]
        last_day = timesheet.month_end(month)
        person = get_object_or_404(User, pk=params.validated_data.get("user", request.user.pk))
        is_own = person.pk == request.user.pk
        if not is_own and not can_read_period(request.user, person, month, last_day):
            raise PermissionDenied("Cet employé n'était pas dans vos équipes sur cette période.")

        sheet = timesheet.build(
            person, month, show_sensitive=is_own or request.user.role == User.Role.ADMIN
        )
        if not is_own:
            record(
                actor=request.user,
                action=AuditLog.Action.DATA_EXPORTED,
                entity_type="Report",
                entity_id=person.pk,
                details={
                    "format": "pdf",
                    "scope": "user",
                    "from": month.isoformat(),
                    "to": last_day.isoformat(),
                },
            )
        response = HttpResponse(timesheet.to_pdf(sheet), content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="releve-heures-{month:%Y-%m}.pdf"'
        return response
