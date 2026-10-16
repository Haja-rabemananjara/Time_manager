from django.db.models import Count, Q
from drf_spectacular.utils import OpenApiExample, extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.teams import services
from apps.teams.models import Team
from apps.teams.serializers import TeamSerializer, TeamWriteSerializer
from apps.users.models import User
from core.pagination import StandardPagination
from core.permissions import IsAdmin, IsManager

TEAM_EXAMPLE = OpenApiExample(
    "Équipe support",
    value={
        "name": "Support client",
        "description": "Équipe du service client",
        "manager_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    },
    request_only=True,
)


@extend_schema_view(
    list=extend_schema(
        tags=["Teams"],
        summary="Lister les équipes",
        description=(
            "Admin : toutes les équipes. Manager : les équipes qu'il dirige. "
            "Employé : les équipes dont il est membre."
        ),
        responses={200: TeamSerializer(many=True), 401: None},
    ),
    retrieve=extend_schema(
        tags=["Teams"],
        summary="Détail d'une équipe",
        responses={200: TeamSerializer, 401: None, 404: None},
    ),
    create=extend_schema(
        tags=["Teams"],
        summary="Créer une équipe (admin)",
        request=TeamWriteSerializer,
        responses={201: TeamSerializer, 400: None, 401: None, 403: None},
        examples=[TEAM_EXAMPLE],
    ),
    partial_update=extend_schema(
        tags=["Teams"],
        summary="Modifier une équipe",
        description="Admin, ou manager de l'équipe. Seul un admin peut changer le manager.",
        request=TeamWriteSerializer,
        responses={200: TeamSerializer, 400: None, 401: None, 403: None, 404: None},
    ),
    destroy=extend_schema(
        tags=["Teams"],
        summary="Supprimer une équipe (admin)",
        description="Refusé (409) tant que l'équipe a des membres actifs.",
        responses={204: None, 401: None, 403: None, 404: None, 409: None},
    ),
)
class TeamViewSet(viewsets.ModelViewSet):
    pagination_class = StandardPagination
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Team.objects.none()
        teams = (
            Team.objects.select_related("manager")
            .order_by("name")
            .annotate(
                member_count=Count(
                    "memberships",
                    filter=Q(memberships__left_at__isnull=True),
                    distinct=True,
                )
            )
        )
        user = self.request.user
        if user.role == User.Role.ADMIN:
            return teams
        if user.role == User.Role.MANAGER:
            return teams.filter(manager=user)
        return teams.filter(
            memberships__user=user,
            memberships__left_at__isnull=True,
        ).distinct()

    def get_permissions(self):
        if self.action in ("create", "destroy"):
            return [IsAdmin()]
        if self.action == "partial_update":
            return [IsManager()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action in ("create", "partial_update"):
            return TeamWriteSerializer
        return TeamSerializer

    def _render(self, team, status_code=status.HTTP_200_OK):
        team = self.get_queryset().get(pk=team.pk)
        data = TeamSerializer(team, context=self.get_serializer_context()).data
        return Response(data, status=status_code)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        team = services.create_team(**serializer.validated_data)
        return self._render(team, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        team = self.get_object()
        serializer = self.get_serializer(team, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        team = services.update_team(team=team, actor=request.user, **serializer.validated_data)
        return self._render(team)

    def destroy(self, request, *args, **kwargs):
        team = self.get_object()
        try:
            services.delete_team(team=team)
        except services.TeamNotEmptyError:
            return Response(
                {"detail": "Retirez d'abord les membres actifs de cette équipe."},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)
