from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.system import services
from apps.system.models import SystemSettings
from apps.system.serializers import CompanySettingsSerializer
from core.permissions import IsAdmin


class CompanySettingsView(APIView):
    """GET / PATCH system/settings -> the company settings, admins only."""

    permission_classes = [IsAdmin]

    @extend_schema(
        tags=["Settings"],
        summary="Paramètres de l'entreprise",
        responses={200: CompanySettingsSerializer, 401: None, 403: None},
    )
    def get(self, request):
        return Response(CompanySettingsSerializer(SystemSettings.load()).data)

    @extend_schema(
        tags=["Settings"],
        summary="Modifier les paramètres de l'entreprise",
        description="Seuils légaux, pointage, télétravail, rappels et conservation des données.",
        request=CompanySettingsSerializer,
        responses={200: CompanySettingsSerializer, 400: None, 401: None, 403: None},
    )
    def patch(self, request):
        serializer = CompanySettingsSerializer(
            SystemSettings.load(), data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        settings = services.update_settings(actor=request.user, **serializer.validated_data)
        return Response(CompanySettingsSerializer(settings).data)
