from typing import cast

from drf_spectacular.utils import OpenApiExample, extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import ClockInSerializer, ClockSerializer
from .services import clock_in, clock_out


class ClockInView(APIView):
    """POST work_mode -> open a clock for the authenticated user."""

    permission_classes = [IsAuthenticated]
    serializer_class = ClockInSerializer

    @extend_schema(
        tags=["Clocks"],
        summary="Pointer son arrivée",
        description=(
            "Ouvre un pointage pour l'utilisateur connecté. "
            "Idempotent : si un pointage est déjà ouvert, il est renvoyé tel quel "
            "avec un statut 200 au lieu de 201."
        ),
        request=ClockInSerializer,
        responses={201: ClockSerializer, 200: ClockSerializer, 400: None, 401: None},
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
        return Response(ClockSerializer(clock).data, status=http_status)


class ClockOutView(APIView):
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
