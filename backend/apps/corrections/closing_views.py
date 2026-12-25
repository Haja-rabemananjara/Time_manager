from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.corrections import closing
from apps.corrections.serializers import CorrectionPersonSerializer
from core.permissions import IsAdmin


class ClosingPeriodSerializer(serializers.Serializer):
    until = serializers.DateField(help_text="Dernier jour de la période à clôturer, inclus.")


class ClosingReminderSerializer(ClosingPeriodSerializer):
    manager = serializers.UUIDField()


class ReminderResultSerializer(serializers.Serializer):
    sent = serializers.BooleanField(help_text="false : déjà relancé aujourd'hui.")


class OpenCorrectionSerializer(serializers.Serializer):
    """The reason stays with the manager who decides: HR only needs the delay."""

    id = serializers.UUIDField()
    requester = CorrectionPersonSerializer()
    proposed_clock_in = serializers.DateTimeField()
    proposed_clock_out = serializers.DateTimeField()
    created_at = serializers.DateTimeField()


class ManagerAnomaliesSerializer(serializers.Serializer):
    manager = CorrectionPersonSerializer(
        allow_null=True, help_text="null : personne sans manager, les admins décident."
    )
    corrections = OpenCorrectionSerializer(many=True)
    undeclared = serializers.IntegerField(help_text="Départs oubliés encore déclarables.")
    reminded_today = serializers.BooleanField()


class ClosingReportSerializer(ClosingPeriodSerializer):
    total_corrections = serializers.IntegerField(help_text="Chaque demande comptée une fois.")
    total_undeclared = serializers.IntegerField()
    total_expired = serializers.IntegerField(
        help_text="Départs oubliés trop anciens pour être corrigés, hors des groupes."
    )
    groups = ManagerAnomaliesSerializer(many=True)


class ClosingView(APIView):
    permission_classes = [IsAdmin]

    @extend_schema(
        tags=["Corrections"],
        summary="Anomalies ouvertes avant clôture, par manager (admin)",
        description=(
            "Demandes de correction non traitées jusqu'à la date donnée, et nombre de "
            "départs oubliés que personne n'a déclarés."
        ),
        parameters=[
            OpenApiParameter(
                "until", OpenApiTypes.DATE, required=True, description="Dernier jour, inclus."
            )
        ],
        responses={200: ClosingReportSerializer, 400: None, 403: None},
    )
    def get(self, request):
        params = ClosingPeriodSerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        return Response(
            ClosingReportSerializer(closing.open_anomalies(params.validated_data["until"])).data
        )


class ClosingReminderView(APIView):
    permission_classes = [IsAdmin]

    @extend_schema(
        tags=["Corrections"],
        summary="Relancer un manager sur ses corrections en attente (admin)",
        description="Une relance au plus par manager et par jour. 400 si rien n'attend.",
        request=ClosingReminderSerializer,
        responses={200: ReminderResultSerializer, 400: None, 403: None},
    )
    def post(self, request):
        params = ClosingReminderSerializer(data=request.data)
        params.is_valid(raise_exception=True)
        sent = closing.remind(params.validated_data["manager"], params.validated_data["until"])
        return Response({"sent": sent})
