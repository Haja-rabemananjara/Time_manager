from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.absences import services
from apps.absences.models import Absence, LeaveRequest
from apps.absences.serializers import (
    AbsenceSerializer,
    AbsenceWriteSerializer,
    LeaveApproveSerializer,
    LeaveRejectSerializer,
    LeaveRequestCreateSerializer,
    LeaveRequestFilterSerializer,
    LeaveRequestSerializer,
)
from apps.schedules.selectors import active_members, can_plan, visible_users
from core.pagination import StandardPagination
from core.permissions import IsManager


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"
    default_detail = "Cette absence chevauche une absence existante."


class AbsenceFilterSerializer(serializers.Serializer):
    user = serializers.UUIDField(required=False)
    team = serializers.UUIDField(required=False, help_text="Membres actuels de cette équipe.")
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)


WRITE_RULE = "Admin, ou manager pour les membres de ses équipes (403 sinon)."


@extend_schema_view(
    list=extend_schema(
        tags=["Absences"],
        summary="Lister les absences",
        description=(
            "Mêmes règles de visibilité que les plannings. Pour les arrêts maladie et les "
            "congés familiaux, le manager voit le type « absence » ; seuls l'admin et "
            "l'employé concerné voient le motif. date_from / date_to : absences qui "
            "recouvrent la période."
        ),
        parameters=[AbsenceFilterSerializer],
    ),
    retrieve=extend_schema(tags=["Absences"], summary="Détail d'une absence"),
    create=extend_schema(
        tags=["Absences"],
        summary="Enregistrer une absence",
        description=f"{WRITE_RULE} Chevauchement avec une autre absence : 409.",
        request=AbsenceWriteSerializer,
        responses={201: AbsenceSerializer, 400: None, 403: None, 409: None},
    ),
    partial_update=extend_schema(
        tags=["Absences"],
        summary="Modifier une absence",
        description=f"{WRITE_RULE} Chevauchement avec une autre absence : 409.",
        request=AbsenceWriteSerializer,
        responses={200: AbsenceSerializer, 400: None, 403: None, 404: None, 409: None},
    ),
    destroy=extend_schema(tags=["Absences"], summary="Supprimer une absence"),
)
class AbsenceViewSet(viewsets.ModelViewSet):
    pagination_class = StandardPagination
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Absence.objects.none()
        absences = Absence.objects.select_related("user").filter(
            user__in=visible_users(self.request.user)
        )
        if self.action == "list":
            params = AbsenceFilterSerializer(data=self.request.query_params)
            params.is_valid(raise_exception=True)
            filters = params.validated_data
            if "user" in filters:
                absences = absences.filter(user_id=filters["user"])
            if "team" in filters:
                absences = absences.filter(user__in=active_members(filters["team"]))
            if "date_from" in filters:
                absences = absences.filter(end_date__gte=filters["date_from"])
            if "date_to" in filters:
                absences = absences.filter(start_date__lte=filters["date_to"])
        return absences

    def get_permissions(self):
        if self.action in ("create", "partial_update", "destroy"):
            return [IsManager()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action in ("create", "partial_update"):
            return AbsenceWriteSerializer
        return AbsenceSerializer

    def _check_can_plan(self, user):
        if not can_plan(self.request.user, user):
            raise PermissionDenied("Vous ne pouvez pas gérer les absences de cet utilisateur.")

    def _render(self, absence, status_code=status.HTTP_200_OK):
        data = AbsenceSerializer(absence, context=self.get_serializer_context()).data
        return Response(data, status=status_code)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self._check_can_plan(serializer.validated_data["user"])
        try:
            absence = services.create_absence(actor=request.user, **serializer.validated_data)
        except services.AbsenceOverlapError:
            raise Conflict
        return self._render(absence, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        absence = self.get_object()
        self._check_can_plan(absence.user)
        serializer = self.get_serializer(absence, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        if "user" in serializer.validated_data:
            self._check_can_plan(serializer.validated_data["user"])
        try:
            absence = services.update_absence(
                absence=absence, actor=request.user, **serializer.validated_data
            )
        except services.AbsenceOverlapError:
            raise Conflict
        return self._render(absence)

    def destroy(self, request, *args, **kwargs):
        absence = self.get_object()
        self._check_can_plan(absence.user)
        services.delete_absence(absence=absence, actor=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema_view(
    list=extend_schema(
        tags=["Demandes de congé"],
        summary="Lister les demandes de congé",
        description=(
            "scope=mine : mes demandes. scope=team : celles de mes équipes (manager) ou "
            "celles des personnes sans manager (admin), sauf les miennes. Un congé "
            "familial apparaît au manager comme « absence »."
        ),
        parameters=[LeaveRequestFilterSerializer],
    ),
    retrieve=extend_schema(tags=["Demandes de congé"], summary="Détail d'une demande de congé"),
    create=extend_schema(
        tags=["Demandes de congé"],
        summary="Demander un congé",
        description=(
            "Pour soi-même, à partir d'aujourd'hui. Prévient ses managers, ou les admins "
            "s'il n'y en a pas. 409 si une absence ou une demande existe sur ces dates. "
            "Congés payés et RTT : 24 jours ouvrables au plus ; autres motifs : un an."
        ),
        request=LeaveRequestCreateSerializer,
        responses={201: LeaveRequestSerializer, 400: None, 409: None},
    ),
    destroy=extend_schema(
        tags=["Demandes de congé"],
        summary="Annuler sa demande en attente",
        responses={204: None, 403: None, 404: None, 409: None},
    ),
)
class LeaveRequestViewSet(viewsets.ModelViewSet):
    pagination_class = StandardPagination
    serializer_class = LeaveRequestSerializer
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return LeaveRequest.objects.none()
        if self.action != "list":
            return services.visible_leave_requests(self.request.user)
        params = LeaveRequestFilterSerializer(data=self.request.query_params)
        params.is_valid(raise_exception=True)
        filters = params.validated_data
        requests = services.visible_leave_requests(self.request.user, scope=filters["scope"])
        if "status" in filters:
            requests = requests.filter(status=filters["status"])
        return requests

    def get_permissions(self):
        if self.action in ("approve", "reject"):
            return [IsManager()]
        return [IsAuthenticated()]

    def _validated(self, serializer_class):
        serializer = serializer_class(data=self.request.data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data

    def _render(self, leave, status_code=status.HTTP_200_OK):
        return Response(self.get_serializer(leave).data, status=status_code)

    def create(self, request, *args, **kwargs):
        leave = services.request_leave(
            requester=request.user, **self._validated(LeaveRequestCreateSerializer)
        )
        return self._render(leave, status.HTTP_201_CREATED)

    def destroy(self, request, *args, **kwargs):
        services.withdraw_leave(leave_id=self.get_object().pk, actor=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(
        tags=["Demandes de congé"],
        summary="Accepter une demande (manager, admin)",
        description="Enregistre l'absence et prévient l'employé. Jamais sa propre demande.",
        request=LeaveApproveSerializer,
        responses={200: LeaveRequestSerializer, 403: None, 404: None, 409: None},
    )
    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        leave = services.approve_leave(
            leave_id=self.get_object().pk,
            reviewer=request.user,
            **self._validated(LeaveApproveSerializer),
        )
        return self._render(leave)

    @extend_schema(
        tags=["Demandes de congé"],
        summary="Refuser une demande (manager, admin)",
        description="Le commentaire est obligatoire : il est transmis à l'employé.",
        request=LeaveRejectSerializer,
        responses={200: LeaveRequestSerializer, 400: None, 403: None, 404: None, 409: None},
    )
    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        leave = services.reject_leave(
            leave_id=self.get_object().pk,
            reviewer=request.user,
            **self._validated(LeaveRejectSerializer),
        )
        return self._render(leave)
