from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.administration import services
from apps.administration.serializers import (
    BootstrapManagerSerializer,
    RoleChangeSerializer,
    TeamManagerChangeSerializer,
)
from apps.teams.models import Team
from apps.teams.serializers import TeamSerializer
from apps.teams.services import update_team
from apps.users.models import User
from apps.users.serializers import UserSerializer
from core.permissions import IsAdmin


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"
    default_detail = "Action impossible dans l'état actuel."


class BootstrapView(APIView):
    """Create the first manager account."""

    permission_classes = [IsAdmin]

    @extend_schema(
        tags=["Admin"],
        summary="Créer le premier manager (admin)",
        request=BootstrapManagerSerializer,
        responses={201: UserSerializer, 400: None, 401: None, 403: None, 409: None},
    )
    def post(self, request):
        serializer = BootstrapManagerSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        try:
            user = services.bootstrap_first_manager(actor=request.user, **serializer.validated_data)
        except services.ManagerAlreadyExistsError:
            raise Conflict("Un manager actif existe déjà.")
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


class UserRoleView(APIView):
    """Change the role of a user."""

    permission_classes = [IsAdmin]

    @extend_schema(
        tags=["Admin"],
        summary="Changer le rôle d'un utilisateur (admin)",
        request=RoleChangeSerializer,
        responses={200: UserSerializer, 400: None, 401: None, 403: None, 404: None, 409: None},
    )
    def patch(self, request, pk):
        user = get_object_or_404(User, pk=pk, deleted_at__isnull=True)
        serializer = RoleChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user = services.change_user_role(
                user=user, actor=request.user, role=serializer.validated_data["role"]
            )
        except services.SelfRoleChangeError:
            raise ValidationError({"role": "Vous ne pouvez pas modifier votre propre rôle."})
        except services.ManagerStillLeadsTeamsError:
            raise Conflict("Réassignez d'abord les équipes dirigées par cet utilisateur.")
        return Response(UserSerializer(user).data)


class TeamManagerView(APIView):
    """Reassign the manager of a team."""

    permission_classes = [IsAdmin]

    @extend_schema(
        tags=["Admin"],
        summary="Réassigner le manager d'une équipe (admin)",
        request=TeamManagerChangeSerializer,
        responses={200: TeamSerializer, 400: None, 401: None, 403: None, 404: None},
    )
    def patch(self, request, pk):
        team = get_object_or_404(Team, pk=pk)
        serializer = TeamManagerChangeSerializer(
            team, data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        team = update_team(team=team, actor=request.user, **serializer.validated_data)
        team.member_count = team.memberships.filter(left_at__isnull=True).count()
        return Response(TeamSerializer(team).data)
