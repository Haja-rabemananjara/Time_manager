from django.db.models import Count, Q
from django.http import FileResponse, HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import (
    OpenApiExample,
    OpenApiParameter,
    extend_schema,
    extend_schema_view,
)
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.negotiation import DefaultContentNegotiation
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.users import import_services, personal_data, services
from apps.users.models import User, UserPreferences
from apps.users.serializers import (
    ImportReportSerializer,
    ImportUploadSerializer,
    MeUpdateSerializer,
    PreferencesSerializer,
    UserCreateSerializer,
    UserSerializer,
    UserUpdateSerializer,
    WallpaperUploadSerializer,
)
from core.pagination import StandardPagination
from core.permissions import IsAdmin, IsManager


class AnyAccept(DefaultContentNegotiation):
    """Never refuses a request for its Accept header: an <img> or a fetch for
    the wallpaper asks for image/*, and errors are still answered in JSON."""

    def select_renderer(self, request, renderers, format_suffix=None):
        return renderers[0], renderers[0].media_type


def _personal_data_file(*, user, actor):
    """The export as a download that no cache may keep."""
    response = HttpResponse(
        personal_data.export(user=user, actor=actor), content_type="application/zip"
    )
    response["Content-Disposition"] = 'attachment; filename="donnees-personnelles.zip"'
    response["Cache-Control"] = "private, no-store"
    return response


@extend_schema_view(
    list=extend_schema(
        tags=["Users"],
        summary="Lister les utilisateurs",
        description=(
            "Admin : tous les utilisateurs. Manager : lui-même et les membres actifs "
            "de ses équipes. Employé : lui-même uniquement.\n\n"
            "La recherche, le filtre de rôle et les compteurs portent sur l'ensemble "
            "visible, pas sur la page affichée. Le bloc `counts` décrit donc ce que "
            "la sélection courante contient, page suivante incluse."
        ),
        parameters=[
            OpenApiParameter(
                "role",
                str,
                enum=User.Role.values,
                description="Ne garder que ce rôle.",
            ),
        ],
        responses={200: UserSerializer(many=True), 400: None, 401: None},
    ),
    retrieve=extend_schema(
        tags=["Users"],
        summary="Détail d'un utilisateur",
        responses={200: UserSerializer, 401: None, 404: None},
    ),
    create=extend_schema(
        tags=["Users"],
        summary="Créer un utilisateur (manager)",
        description="Réservé aux managers : ils enregistrent les nouveaux utilisateurs.",
        request=UserCreateSerializer,
        responses={201: UserSerializer, 400: None, 401: None, 403: None},
        examples=[
            OpenApiExample(
                "Nouvel employé",
                value={
                    "first_name": "Chaymae",
                    "last_name": "Oisti",
                    "email": "chaymae@primebank.com",
                    "phone": "0601020304",
                },
                request_only=True,
            )
        ],
    ),
    partial_update=extend_schema(
        tags=["Users"],
        summary="Modifier un utilisateur",
        description=(
            "L'adresse e-mail, le rôle et l'activation sont réservés aux admins. "
            "L'adresse sert à se connecter, aussi avec Microsoft."
        ),
        request=UserUpdateSerializer,
        responses={200: UserSerializer, 400: None, 401: None, 403: None, 404: None},
        examples=[
            OpenApiExample(
                "Changer le téléphone",
                value={"phone": "0611223344"},
                request_only=True,
            )
        ],
    ),
    destroy=extend_schema(
        tags=["Users"],
        summary="Désactiver un utilisateur (admin)",
        description=(
            "Réservé aux admins. Désactivation logique, le compte n'est pas effacé. "
            "Refusé (400) tant que la personne dirige une équipe."
        ),
        responses={204: None, 400: None, 401: None, 403: None, 404: None},
    ),
)
class UserViewSet(viewsets.ModelViewSet):
    pagination_class = StandardPagination
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ["first_name", "last_name", "email"]
    ordering_fields = ["last_name", "first_name", "role", "pole", "is_active"]
    ordering = ["last_name", "first_name", "pk"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return User.objects.none()
        return self._only_role(self._visible())

    def _visible(self):
        """Who the caller may see, before any filter they asked for."""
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

    def _only_role(self, queryset):
        """Narrows to one role, server side."""
        role = self.request.query_params.get("role")
        if not role:
            return queryset
        if role not in User.Role.values:
            raise ValidationError({"role": "Rôle inconnu."})
        return queryset.filter(role=role)

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        response.data["counts"] = self._counts()
        return response

    def _counts(self):
        """Totals over the whole visible set."""
        selected = self.filter_queryset(self.get_queryset()).aggregate(
            total=Count("pk", distinct=True),
            active=Count("pk", distinct=True, filter=Q(is_active=True)),
            inactive=Count("pk", distinct=True, filter=Q(is_active=False)),
        )
        return {**selected, "by_role": self._by_role()}

    def _by_role(self):
        """How many users each role holds, ignoring the role filter itself."""
        rows = (
            self.filter_queryset(self._visible())
            .order_by()
            .values("role")
            .annotate(total=Count("pk", distinct=True))
        )
        found = {row["role"]: row["total"] for row in rows}
        return {role: found.get(role, 0) for role in User.Role.values}

    def get_permissions(self):
        if self.action == "create":
            return [IsManager()]
        if self.action in ("destroy", "import_csv", "personal_data_of"):
            return [IsAdmin()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        if self.action == "partial_update":
            return UserUpdateSerializer
        if self.action == "me" and self.request.method == "PATCH":
            return MeUpdateSerializer
        if self.action == "preferences":
            return PreferencesSerializer
        if self.action == "wallpaper":
            return WallpaperUploadSerializer
        if self.action == "import_csv":
            return ImportUploadSerializer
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
        services.set_user_active(user=user, actor=request.user, is_active=False, deleted=True)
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
                value={"phone": "0611223344"},
                request_only=True,
            )
        ],
    )
    @extend_schema(
        methods=["DELETE"],
        tags=["Users"],
        summary="Supprimer mon compte",
        description=(
            "Suppression logique : le compte est désactivé. "
            "Refusée (400) tant qu'on dirige une équipe."
        ),
        responses={204: None, 400: None, 401: None},
    )
    @action(detail=False, methods=["get", "patch", "delete"])
    def me(self, request):
        user = request.user
        if request.method == "DELETE":
            services.set_user_active(user=user, actor=user, is_active=False, deleted=True)
            return Response(status=status.HTTP_204_NO_CONTENT)
        if request.method == "PATCH":
            serializer = self.get_serializer(user, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            user = services.update_user(user=user, actor=user, **serializer.validated_data)
        return self._render(user)

    @extend_schema(
        methods=["GET"],
        tags=["Users"],
        summary="Mes préférences d'affichage",
        responses={200: PreferencesSerializer, 401: None},
    )
    @extend_schema(
        methods=["PATCH"],
        tags=["Users"],
        summary="Modifier mes préférences d'affichage",
        request=PreferencesSerializer,
        responses={200: PreferencesSerializer, 400: None, 401: None},
        examples=[
            OpenApiExample(
                "Passer en mode sombre",
                value={"theme": "dark"},
                request_only=True,
            )
        ],
    )
    @action(detail=False, methods=["get", "patch"], url_path="me/preferences")
    def preferences(self, request):
        preferences, _ = UserPreferences.objects.get_or_create(user=request.user)
        if request.method == "PATCH":
            serializer = self.get_serializer(preferences, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save()
            return Response(serializer.data)
        return Response(self.get_serializer(preferences).data)

    @extend_schema(
        methods=["GET"],
        tags=["Users"],
        summary="Mon fond d'écran importé",
        description="Renvoyé seulement à son propriétaire connecté.",
        responses={
            (200, "image/webp"): OpenApiTypes.BINARY,
            401: None,
            404: None,
        },
    )
    @extend_schema(
        methods=["DELETE"],
        tags=["Users"],
        summary="Supprimer mon fond d'écran importé",
        description="Efface l'image ; si elle était choisie, le fond revient à Aucun.",
        responses={200: PreferencesSerializer, 401: None},
    )
    @extend_schema(
        methods=["POST"],
        tags=["Users"],
        summary="Importer mon fond d'écran",
        description=(
            "JPG, PNG ou WebP, 5 Mo max, 1280 x 720 px min. L'image est "
            "réenregistrée en WebP sans ses métadonnées (position GPS comprise), "
            "remplace l'image précédente et devient le fond d'écran choisi."
        ),
        request={"multipart/form-data": WallpaperUploadSerializer},
        responses={200: PreferencesSerializer, 400: None, 401: None},
    )
    @action(
        detail=False,
        methods=["get", "post", "delete"],
        url_path="me/wallpaper",
        parser_classes=[MultiPartParser],
        content_negotiation_class=AnyAccept,
    )
    def wallpaper(self, request):
        if request.method == "GET":
            preferences = UserPreferences.objects.filter(user=request.user).first()
            if preferences is None or not preferences.wallpaper_image:
                raise NotFound("Aucune image importée.")
            response = FileResponse(
                preferences.wallpaper_image.open("rb"), content_type="image/webp"
            )
            response["Cache-Control"] = "private, no-cache"
            return response
        if request.method == "DELETE":
            preferences = services.remove_custom_wallpaper(user=request.user)
            return Response(PreferencesSerializer(preferences).data)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        preferences = services.set_custom_wallpaper(
            user=request.user, upload=serializer.validated_data["image"]
        )
        return Response(PreferencesSerializer(preferences).data)

    @extend_schema(
        tags=["Users"],
        summary="Mes données personnelles (RGPD)",
        description="Droit d'accès : un ZIP de fichiers CSV. Chaque export est journalisé.",
        responses={(200, "application/zip"): OpenApiTypes.BINARY, 401: None},
    )
    @action(detail=False, methods=["get"], url_path="me/personal-data")
    def my_personal_data(self, request):
        return _personal_data_file(user=request.user, actor=request.user)

    @extend_schema(
        tags=["Users"],
        summary="Données personnelles d'un salarié (admin)",
        description=(
            "Pour répondre à une demande d'accès, même après un départ. Refusé aux "
            "managers : l'export contient les motifs d'absence. Chaque export est journalisé."
        ),
        responses={
            (200, "application/zip"): OpenApiTypes.BINARY,
            401: None,
            403: None,
            404: None,
        },
    )
    @action(detail=True, methods=["get"], url_path="personal-data")
    def personal_data_of(self, request, pk=None):
        return _personal_data_file(user=self.get_object(), actor=request.user)

    @extend_schema(
        tags=["Users"],
        summary="Importer des salariés par CSV (admin)",
        request={
            "multipart/form-data": {
                "type": "object",
                "properties": {"file": {"type": "string", "format": "binary"}},
                "required": ["file"],
            }
        },
        responses={200: ImportReportSerializer, 400: None, 401: None, 403: None},
    )
    @action(detail=False, methods=["post"], url_path="import", parser_classes=[MultiPartParser])
    def import_csv(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            report = import_services.import_users(
                request=request, upload=serializer.validated_data["file"]
            )
        except import_services.ImportFileError as error:
            raise ValidationError({"file": str(error)})
        return Response(ImportReportSerializer(report).data)
