from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.schedules import services
from apps.schedules.models import Schedule, ScheduleTemplate, WorkMode
from apps.schedules.selectors import active_members, can_plan, visible_users
from apps.schedules.serializers import (
    RemoteDecisionSerializer,
    ScheduleSerializer,
    ScheduleTemplateSerializer,
    ScheduleTemplateWriteSerializer,
    ScheduleWriteSerializer,
)
from apps.users.models import User
from core.pagination import StandardPagination
from core.permissions import IsManager

WRITE_ACTIONS = ("create", "partial_update", "destroy")


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"
    default_detail = "Ce créneau chevauche un créneau existant."


class ScheduleFilterSerializer(serializers.Serializer):
    user = serializers.UUIDField(required=False)
    team = serializers.UUIDField(required=False, help_text="Membres actuels de cette équipe.")
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    remote_status = serializers.ChoiceField(choices=Schedule.RemoteStatus.choices, required=False)


class TemplateFilterSerializer(serializers.Serializer):
    user = serializers.UUIDField(required=False)


class _PlanningViewSet(viewsets.ModelViewSet):
    """Rules applicable to both dated time slots and the standard weekly schedule."""

    pagination_class = StandardPagination
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    model = None
    read_serializer_class = None
    write_serializer_class = None
    filter_serializer_class = None

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return self.model.objects.none()
        slots = self.model.objects.select_related("user").filter(
            user__in=visible_users(self.request.user)
        )
        if self.action == "list":
            params = self.filter_serializer_class(data=self.request.query_params)
            params.is_valid(raise_exception=True)
            slots = self.apply_filters(slots, params.validated_data)
        return slots

    def apply_filters(self, slots, filters):
        if "user" in filters:
            slots = slots.filter(user_id=filters["user"])
        return slots

    def get_permissions(self):
        if self.action in WRITE_ACTIONS:
            return [IsManager()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action in ("create", "partial_update"):
            return self.write_serializer_class
        return self.read_serializer_class

    def _check_can_plan(self, user):
        if not can_plan(self.request.user, user):
            raise PermissionDenied("Vous ne pouvez pas planifier cet utilisateur.")

    def _render(self, slot, status_code=status.HTTP_200_OK):
        return Response(self.read_serializer_class(slot).data, status=status_code)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        self._check_can_plan(data["user"])
        try:
            slot = services.create_slot(model=self.model, actor=request.user, **data)
        except services.ScheduleOverlapError:
            raise Conflict
        return self._render(slot, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        slot = self.get_object()
        self._check_can_plan(slot.user)
        serializer = self.get_serializer(slot, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        if "user" in serializer.validated_data:
            self._check_can_plan(serializer.validated_data["user"])
        try:
            slot = services.update_slot(slot=slot, actor=request.user, **serializer.validated_data)
        except services.ScheduleOverlapError:
            raise Conflict
        return self._render(slot)

    def destroy(self, request, *args, **kwargs):
        slot = self.get_object()
        self._check_can_plan(slot.user)
        services.delete_slot(slot=slot, actor=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


VISIBILITY = (
    "Admin : tout le monde. Manager : lui-même et les membres actifs de ses équipes. "
    "Employé : lui-même."
)
WRITE_RULE = "Admin, ou manager pour les membres de ses équipes (403 sinon)."


@extend_schema_view(
    list=extend_schema(
        tags=["Schedules"],
        summary="Lister les créneaux",
        description=VISIBILITY,
        parameters=[ScheduleFilterSerializer],
    ),
    retrieve=extend_schema(tags=["Schedules"], summary="Détail d'un créneau"),
    create=extend_schema(
        tags=["Schedules"],
        summary="Créer un créneau",
        description=f"{WRITE_RULE} Chevauchement avec un créneau du même jour : 409.",
        request=ScheduleWriteSerializer,
        responses={201: ScheduleSerializer, 400: None, 403: None, 409: None},
    ),
    partial_update=extend_schema(
        tags=["Schedules"],
        summary="Modifier un créneau",
        description=f"{WRITE_RULE} Chevauchement avec un créneau du même jour : 409.",
        request=ScheduleWriteSerializer,
        responses={200: ScheduleSerializer, 400: None, 403: None, 404: None, 409: None},
    ),
    destroy=extend_schema(tags=["Schedules"], summary="Supprimer un créneau"),
)
class ScheduleViewSet(_PlanningViewSet):
    model = Schedule
    read_serializer_class = ScheduleSerializer
    write_serializer_class = ScheduleWriteSerializer
    filter_serializer_class = ScheduleFilterSerializer

    def get_permissions(self):
        """An employee can create their own remote work request."""
        if self.action == "create":
            return [IsAuthenticated()]
        if self.action == "remote":
            return [IsManager()]
        return super().get_permissions()

    def apply_filters(self, slots, filters):
        slots = super().apply_filters(slots, filters)
        if "team" in filters:
            slots = slots.filter(user__in=active_members(filters["team"]))
        if "date_from" in filters:
            slots = slots.filter(date__gte=filters["date_from"])
        if "date_to" in filters:
            slots = slots.filter(date__lte=filters["date_to"])
        if "remote_status" in filters:
            slots = slots.filter(remote_status=filters["remote_status"])
        return slots

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if request.user.role != User.Role.ADMIN and data["user"] == request.user:
            # Nobody plans their own days except an admin: they can only ask.
            self._check_own_remote_request(data)
        elif request.user.role == User.Role.EMPLOYEE:
            raise PermissionDenied("Vous ne pouvez planifier que vous-même.")
        else:
            self._check_can_plan(data["user"])
        try:
            slot = services.create_slot(model=self.model, actor=request.user, **data)
        except services.ScheduleOverlapError:
            raise Conflict
        except services.RemoteRequestError as error:
            raise ValidationError(str(error))
        return self._render(slot, status.HTTP_201_CREATED)

    def _check_own_remote_request(self, data):
        """For their own days, a person creates only a remote work request."""
        if data.get("work_mode") != WorkMode.REMOTE:
            raise PermissionDenied("Vous ne pouvez créer qu'une demande de télétravail.")
        if data.get("type", Schedule.Type.WORK) != Schedule.Type.WORK:
            raise PermissionDenied("Vous ne pouvez créer qu'un créneau de travail.")
        data["remote_status"] = Schedule.RemoteStatus.PENDING
        data["remote_requested_at"] = timezone.now()

    @extend_schema(
        tags=["Schedules"],
        summary="Valider ou refuser une demande de télétravail",
        description=(
            "Décidée par le manager de l'équipe du demandeur (403 sinon). "
            "Un manager n'a pas de validation à obtenir pour son propre créneau."
        ),
        request=RemoteDecisionSerializer,
        responses={200: ScheduleSerializer, 400: None, 403: None, 404: None},
    )
    @action(detail=True, methods=["patch"])
    def remote(self, request, pk=None):
        schedule = self.get_object()
        self._check_can_plan(schedule.user)
        serializer = RemoteDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            schedule = services.decide_remote(
                schedule=schedule, actor=request.user, status=serializer.validated_data["status"]
            )
        except services.RemoteDecisionError as error:
            raise ValidationError(str(error))
        return self._render(schedule)

    @extend_schema(
        tags=["Schedules"],
        summary="Demander ou annuler le télétravail sur un de ses créneaux",
        description=(
            "POST : un jour de travail au bureau de l'utilisateur connecté devient une "
            "demande de télétravail en attente. DELETE : retire une demande en attente ; "
            "un créneau demandé de zéro est supprimé, un créneau planifié par un autre "
            "repasse au bureau. Uniquement sur ses propres créneaux (400 sinon)."
        ),
        request=None,
        responses={200: ScheduleSerializer, 204: None, 400: None, 404: None},
    )
    @action(detail=True, methods=["post", "delete"], url_path="remote-request")
    def remote_request(self, request, pk=None):
        schedule = self.get_object()
        try:
            if request.method == "DELETE":
                schedule = services.cancel_remote_request(schedule=schedule, actor=request.user)
            else:
                schedule = services.request_remote(schedule=schedule, actor=request.user)
        except services.RemoteRequestError as error:
            raise ValidationError(str(error))
        if schedule is None:
            return Response(status=status.HTTP_204_NO_CONTENT)
        return self._render(schedule)


@extend_schema_view(
    list=extend_schema(
        tags=["Schedules"],
        summary="Lister les semaines types",
        description=VISIBILITY,
        parameters=[TemplateFilterSerializer],
    ),
    retrieve=extend_schema(tags=["Schedules"], summary="Détail d'une semaine type"),
    create=extend_schema(
        tags=["Schedules"],
        summary="Créer un créneau de semaine type",
        description=(
            f"{WRITE_RULE} Chevauchement le même jour de la semaine, sur des périodes de "
            "validité qui se recouvrent : 409."
        ),
        request=ScheduleTemplateWriteSerializer,
        responses={201: ScheduleTemplateSerializer, 400: None, 403: None, 409: None},
    ),
    partial_update=extend_schema(
        tags=["Schedules"],
        summary="Modifier un créneau de semaine type",
        request=ScheduleTemplateWriteSerializer,
        responses={
            200: ScheduleTemplateSerializer,
            400: None,
            403: None,
            404: None,
            409: None,
        },
    ),
    destroy=extend_schema(tags=["Schedules"], summary="Supprimer un créneau de semaine type"),
)
class ScheduleTemplateViewSet(_PlanningViewSet):
    model = ScheduleTemplate
    read_serializer_class = ScheduleTemplateSerializer
    write_serializer_class = ScheduleTemplateWriteSerializer
    filter_serializer_class = TemplateFilterSerializer
