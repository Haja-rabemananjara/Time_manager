from typing import cast

from drf_spectacular.utils import extend_schema
from rest_framework.generics import ListCreateAPIView, UpdateAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.throttling import UserRateThrottle

from apps.feedback.models import Feedback
from apps.feedback.serializers import (
    FeedbackCreateSerializer,
    FeedbackQuerySerializer,
    FeedbackSerializer,
)
from apps.feedback.services import tell_admins
from core.pagination import StandardPagination
from core.permissions import IsAdmin


class FeedbackThrottle(UserRateThrottle):
    """Enough for real remarks, not for flooding the admins."""

    scope = "feedback"
    rate = "10/hour"


class FeedbackListCreateView(ListCreateAPIView):
    """POST: anyone logged in sends feedback. GET: the admins read it."""

    pagination_class = StandardPagination

    def get_permissions(self):
        return [IsAuthenticated()] if self.request.method == "POST" else [IsAdmin()]

    def get_throttles(self):
        return [FeedbackThrottle()] if self.request.method == "POST" else []

    def get_serializer_class(self):  # pyright: ignore[reportIncompatibleMethodOverride]
        if self.request.method == "POST":
            return FeedbackCreateSerializer
        return FeedbackSerializer

    @extend_schema(
        tags=["Feedback"],
        summary="Avis reçus",
        description=(
            "Liste paginée, du plus récent au plus ancien. Filtres facultatifs : "
            "?status= (new, read, done) et ?category= (bug, idea, other). "
            "Réservé aux administrateurs."
        ),
        parameters=[FeedbackQuerySerializer],
        responses={200: FeedbackSerializer(many=True), 400: None, 401: None, 403: None},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Feedback"],
        summary="Envoyer un avis sur l'application",
        description=(
            "Tout utilisateur connecté. Catégorie bug, idée ou autre ; message de 2000 "
            "caractères au plus. Lu par les admins. 10 avis par heure."
        ),
        request=FeedbackCreateSerializer,
        responses={201: FeedbackCreateSerializer, 400: None, 401: None, 429: None},
    )
    def post(self, request, *args, **kwargs):
        return super().post(request, *args, **kwargs)

    def get_queryset(self):  # pyright: ignore[reportIncompatibleMethodOverride]
        query = FeedbackQuerySerializer(data=self.request.query_params)
        query.is_valid(raise_exception=True)
        filters = cast(dict, query.validated_data)
        return Feedback.objects.select_related("author").filter(**filters)

    def perform_create(self, serializer):
        tell_admins(serializer.save(author=self.request.user))


class FeedbackStatusView(UpdateAPIView):
    """PATCH: an admin marks a remark as read or done."""

    permission_classes = [IsAdmin]
    serializer_class = FeedbackSerializer
    queryset = Feedback.objects.select_related("author")
    http_method_names = ["patch"]

    @extend_schema(
        tags=["Feedback"],
        summary="Changer le statut d'un avis",
        description="Seul le statut change (new, read, done). Réservé aux administrateurs.",
        responses={200: FeedbackSerializer, 400: None, 401: None, 403: None, 404: None},
    )
    def patch(self, request, *args, **kwargs):
        return super().patch(request, *args, **kwargs)
