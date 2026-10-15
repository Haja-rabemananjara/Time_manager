from django.db.models import Q
from drf_spectacular.utils import OpenApiExample, extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.users import services
from apps.users.models import User
from apps.users.serializers import (
    MeUpdateSerializer,
    UserCreateSerializer,
    UserSerializer,
    UserUpdateSerializer,
)
from core.pagination import StandardPagination
from core.permissions import IsAdmin, IsManager


@extend_schema_view(
    list=extend_schema(
        tags=["Users"],
        summary="Lister les utilisateurs",
        description=(
            "Admin : tous les utilisateurs. Manager : lui-même et les membres actifs "
            "de ses équipes. Employé : lui-même uniquement."
        ),
        responses={200: UserSerializer(many=True), 401: None},
    ),
    retrieve=extend_schema(
        tags=["Users"],
        summary="Détail d'un utilisateur",
        responses={200: UserSerializer, 401: None, 404: None},
    ),
    create=extend_schema(
        tags=["Users"],
        summary="Créer un utilisateur (manager)",
        description=(
            "Réservé aux managers : les utilisateurs non identifiés "
            "sont enregistrés par un manager."
        ),
        request=UserCreateSerializer,
        responses={201: UserSerializer, 400: None, 401: None, 403: None},
        examples=[
            OpenApiExample(
                "Nouvel employé",
                value={
                    "first_name": "Chaymae",
                    "last_name": "Oisti",
                    "email": "chaymae@trinity.com",
                    "phone_number": "0601020304",
                },
                request_only=True,
            )
        ],
    ),
    partial_update=extend_schema(
        tags=["Users"],
        summary="Modifier un utilisateur",
        request=UserUpdateSerializer,
        responses={200: UserSerializer, 400: None, 401: None, 403: None, 404: None},
        examples=[
            OpenApiExample(
                "Changer le téléphone",
                value={"phone_number": "0611223344"},
                request_only=True,
            )
        ],
    ),
    destroy=extend_schema(
        tags=["Users"],
        summary="Désactiver un utilisateur (admin)",
        description=(
            "Réservé aux admins. Suppression logique : "
            "le compte est désactivé, pas effacé."
        ),
        responses={204: None, 401: None, 403: None, 404: None},
    ),
)
class UserViewSet(viewsets.ModelViewSet):
    pagination_class = StandardPagination
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return User.objects.none()
        user = self.request.user
        if user.role == User.Role.ADMIN:
            return User.objects.all()
        if user.role == User.Role.MANAGER:
            return User.objects.filter(
                Q(pk=user.pk)
                | Q(
                    is_active=True,
                    team_memberships__team__manager=user,
                    team_memberships__left_at__isnull=True,
                )
            ).distinct()
        return User.objects.filter(pk=user.pk)

    def get_permissions(self):
        if self.action == "create":
            return [IsManager()]
        if self.action == "destroy":
            return [IsAdmin()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        if self.action == "partial_update":
            return UserUpdateSerializer
        if self.action == "me" and self.request.method == "PATCH":
            return MeUpdateSerializer
        return UserSerializer

    def _render(self, user, status_code=status.HTTP_200_OK):
        data = UserSerializer(user, context=self.get_serializer_context()).data
        return Response(data, status=status_code)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = services.create_user(actor=request.user, **serializer.validated_data)
        return self._render(user, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        user = self.get_object()
        serializer = self.get_serializer(user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        user = services.update_user(user=user, actor=request.user, **serializer.validated_data)
        return self._render(user)

    def destroy(self, request, *args, **kwargs):
        user = self.get_object()
        services.set_user_active(user=user, actor=request.user, is_active=False)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(
        methods=["GET"],
        tags=["Users"],
        summary="Mon profil",
        responses={200: UserSerializer, 401: None},
    )
    @extend_schema(
        methods=["PATCH"],
        tags=["Users"],
        summary="Modifier mon profil",
        request=MeUpdateSerializer,
        responses={200: UserSerializer, 400: None, 401: None},
        examples=[
            OpenApiExample(
                "Changer mon téléphone",
                value={"phone_number": "0611223344"},
                request_only=True,
            )
        ],
    )
    @extend_schema(
        methods=["DELETE"],
        tags=["Users"],
        summary="Supprimer mon compte",
        description="Suppression logique : le compte est désactivé.",
        responses={204: None, 401: None},
    )
    @action(detail=False, methods=["get", "patch", "delete"])
    def me(self, request):
        user = request.user
        if request.method == "DELETE":
            services.set_user_active(user=user, actor=user, is_active=False)
            return Response(status=status.HTTP_204_NO_CONTENT)
        if request.method == "PATCH":
            serializer = self.get_serializer(user, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            user = services.update_user(user=user, actor=user, **serializer.validated_data)
        return self._render(user)