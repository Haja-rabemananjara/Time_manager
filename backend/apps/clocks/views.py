from datetime import timedelta
from typing import cast

from django.utils import timezone
from drf_spectacular.utils import OpenApiExample, extend_schema
from rest_framework import status
from rest_framework.generics import ListAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.schedules.selectors import visible_users
from core.pagination import StandardPagination

from .ratelimit import ClockRateLimitMixin, clock_ratelimit
from .selectors import (
    get_clock_history,
    get_open_clock,
    get_review_clocks,
    get_summary,
    presence,
)
from .serializers import (
    ClockedInSerializer,
    ClockInSerializer,
    ClockRangeQuerySerializer,
    ClockSerializer,
    ClockSummarySerializer,
    PresenceSerializer,
)
from .services import clock_in, clock_out


@clock_ratelimit
class ClockInView(ClockRateLimitMixin, APIView):
    """POST work_mode -> open a clock for the authenticated user."""

    permission_classes = [IsAuthenticated]
    serializer_class = ClockInSerializer

    @extend_schema(
        tags=["Clocks"],
        summary="Pointer son arrivée",
        description=(
            "Ouvre un pointage pour l'utilisateur connecté. "
            "Idempotent : si un pointage est déjà ouvert, il est renvoyé tel quel "
            "avec un statut 200 au lieu de 201. Pointer un jour de congé est permis : "
            "les heures comptent, et day_off vaut vrai pour prévenir la personne."
        ),
        request=ClockInSerializer,
        responses={201: ClockedInSerializer, 200: ClockedInSerializer, 400: None, 401: None},
        examples=[
            OpenApiExample(
                "Arrivée au bureau",
                value={"work_mode": "office"},
                request_only=True,
            )
        ],
    )
    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = cast("dict[str, str]", serializer.validated_data)

        clock, created = clock_in(user=request.user, work_mode=data["work_mode"])
        http_status = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(ClockedInSerializer(clock).data, status=http_status)


@clock_ratelimit
class ClockOutView(ClockRateLimitMixin, APIView):
    """POST -> close the authenticated user's open clock."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Clocks"],
        summary="Pointer son départ",
        description=(
            "Ferme le pointage ouvert de l'utilisateur connecté avec l'heure serveur. "
            "Renvoie 400 (code no_open_clock) s'il n'y a aucun pointage ouvert."
        ),
        request=None,
        responses={200: ClockSerializer, 400: None, 401: None},
    )
    def post(self, request):
        clock = clock_out(user=request.user)
        return Response(ClockSerializer(clock).data, status=status.HTTP_200_OK)


def _resolve_range(request, default_days: int):
    """Reads ?from=&to= (validated) and falls back to a default window.

    Defaults to [now - default_days, now] when the client omits them.
    """
    query = ClockRangeQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    data = query.validated_data
    end = data.get("date_to") or timezone.now()  # type: ignore
    start = data.get("date_from") or (end - timedelta(days=default_days))  # type: ignore
    return start, end


class ClockHistoryView(ListAPIView):
    """GET /clocks/me -> the authenticated user's clocks, paginated."""

    permission_classes = [IsAuthenticated]
    serializer_class = ClockSerializer
    pagination_class = StandardPagination

    @extend_schema(
        tags=["Clocks"],
        summary="Mon historique de pointages",
        description=(
            "Liste paginée des pointages de l'utilisateur connecté, du plus "
            "récent au plus ancien. Filtrable par période via ?from=&to= "
            "(ISO 8601). Sans bornes : les 30 derniers jours."
        ),
        parameters=[ClockRangeQuerySerializer],
        responses={200: ClockSerializer(many=True), 401: None},
    )
    def get_queryset(self):  # pyright: ignore[reportIncompatibleMethodOverride]
        start, end = _resolve_range(self.request, default_days=30)
        return get_clock_history(self.request.user, start, end)


class ClockSummaryView(APIView):
    """GET /clocks/me/summary -> worked hours per day + total."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Clocks"],
        summary="Mon résumé d'heures",
        description=(
            "Heures travaillées par jour (heure locale) et total sur la "
            "période ?from=&to=. Seuls les pointages terminés comptent ; "
            "un pointage ouvert ou incomplet vaut zéro. Sans bornes : "
            "les 7 derniers jours."
        ),
        parameters=[ClockRangeQuerySerializer],
        responses={200: ClockSummarySerializer, 401: None},
    )
    def get(self, request):
        start, end = _resolve_range(request, default_days=7)
        summary = get_summary(request.user, start, end)
        return Response(ClockSummarySerializer(summary).data)


class ClockReviewView(ListAPIView):
    """GET /clocks/me/review -> clocks the user must regularise."""

    permission_classes = [IsAuthenticated]
    serializer_class = ClockSerializer
    pagination_class = StandardPagination

    @extend_schema(
        tags=["Clocks"],
        summary="Mes pointages à régulariser",
        description=(
            "Pointages signalés needs_review (oubli de dépointage détecté). "
            "Alimente la bannière 'action requise' au retour de l'employé."
        ),
        responses={200: ClockSerializer(many=True), 401: None},
    )
    def get_queryset(self):  # pyright: ignore[reportIncompatibleMethodOverride]
        return get_review_clocks(self.request.user)


class ClockCurrentView(APIView):
    """GET /clocks/me/current -> the open clock, or null."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Clocks"],
        summary="Mon pointage en cours",
        description=(
            "Renvoie le pointage ouvert de l'utilisateur connecté, "
            "ou null s'il n'a pas de pointage en cours."
        ),
        responses={200: ClockSerializer, 401: None},
    )
    def get(self, request):
        clock = get_open_clock(request.user)
        data = ClockSerializer(clock).data if clock else None
        return Response(data)


def shows_detail(actor, user) -> bool:
    """Times and precisions are for the person, their manager and the admins."""
    return actor.role != actor.Role.EMPLOYEE or actor.pk == user.pk


class PresenceView(APIView):
    """GET /presence -> today's presence of everyone the user may see."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Clocks"],
        summary="Présence du jour",
        description=(
            "Une ligne par personne visible (admin : tout le monde ; manager : "
            "lui-même et son équipe ; employé : lui-même). Statuts : office, "
            "remote, absent, forgotten (pointage oublié), missing (prévu mais pas "
            "pointé), idle. Le motif d'une absence n'est jamais donné."
        ),
        responses={200: PresenceSerializer(many=True), 401: None},
    )
    def get(self, request):
        people = list(visible_users(request.user).filter(is_active=True))
        rows = [
            {
                "user_id": row["user"].pk,
                "status": row["status"],
                "label": row["label"],
                "detail": row["detail"] if shows_detail(request.user, row["user"]) else None,
            }
            for row in presence(people)
        ]
        return Response(PresenceSerializer(rows, many=True).data)
