from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import serializers, status, viewsets
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.absences import services
from apps.absences.models import Absence
from apps.absences.serializers import AbsenceSerializer, AbsenceWriteSerializer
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
