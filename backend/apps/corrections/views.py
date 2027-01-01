from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.corrections import services
from apps.corrections.models import CorrectionRequest
from apps.corrections.serializers import (
    ApproveSerializer,
    CorrectionCreateSerializer,
    CorrectionSerializer,
    RejectSerializer,
)
from core.pagination import StandardPagination
from core.permissions import IsManager


@extend_schema_view(
    list=extend_schema(
        tags=["Corrections"],
        summary="Lister les demandes de correction",
        description=(
            "scope=mine : mes demandes. scope=team : celles de mes équipes "
            "(manager) ou des personnes sans manager (admin). Filtre optionnel : status."
        ),
        parameters=[
            OpenApiParameter("scope", OpenApiTypes.STR, enum=["mine", "team"]),
            OpenApiParameter("status", OpenApiTypes.STR, enum=["pending", "approved", "rejected"]),
        ],
        responses={200: CorrectionSerializer(many=True), 401: None, 403: None},
    ),
    retrieve=extend_schema(
        tags=["Corrections"],
        summary="Détail d'une demande de correction",
        responses={200: CorrectionSerializer, 401: None, 404: None},
    ),
    create=extend_schema(
        tags=["Corrections"],
        summary="Demander la correction d'un pointage",
        description=(
            "Un employé ne corrige que ses propres pointages. Max 30 jours en arrière, "
            "et 14 h par pointage (réglage incomplete_after_hours)."
        ),
        request=CorrectionCreateSerializer,
        responses={201: CorrectionSerializer, 400: None, 401: None, 403: None, 409: None},
    ),
)
class CorrectionViewSet(viewsets.GenericViewSet):
    pagination_class = StandardPagination
    serializer_class = CorrectionSerializer
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return CorrectionRequest.objects.none()
        if self.action == "list":
            return services.visible_corrections(
                self.request.user,
                scope=self.request.query_params.get("scope", "mine"),
                status=self.request.query_params.get("status"),
            )
        return services.visible_corrections(self.request.user, scope="all")

    def get_permissions(self):
        if self.action in ("approve", "reject"):
            return [IsManager()]
        return [IsAuthenticated()]

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(self.get_queryset())
        return self.get_paginated_response(CorrectionSerializer(page, many=True).data)

    def retrieve(self, request, *args, **kwargs):
        return Response(CorrectionSerializer(self.get_object()).data)

    def create(self, request, *args, **kwargs):
        serializer = CorrectionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        correction = services.create_correction(requester=request.user, **serializer.validated_data)
        return Response(CorrectionSerializer(correction).data, status=status.HTTP_201_CREATED)

    @extend_schema(
        tags=["Corrections"],
        summary="Approuver une demande (manager, admin)",
        description=(
            "Crée le nouveau pointage et marque l'ancien « superseded ». "
            "403 si on décide sa propre demande ou si l'employé n'est pas dans son équipe."
        ),
        request=ApproveSerializer,
        responses={
            200: CorrectionSerializer,
            400: None,
            401: None,
            403: None,
            404: None,
            409: None,
        },
    )
    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        correction = self.get_object()
        serializer = ApproveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        correction = services.approve(
            correction_id=correction.pk, reviewer=request.user, **serializer.validated_data
        )
        return Response(CorrectionSerializer(correction).data)

    @extend_schema(
        tags=["Corrections"],
        summary="Rejeter une demande (manager, admin)",
        description="Le commentaire est obligatoire. Le pointage d'origine reste actif.",
        request=RejectSerializer,
        responses={
            200: CorrectionSerializer,
            400: None,
            401: None,
            403: None,
            404: None,
            409: None,
        },
    )
    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        correction = self.get_object()
        serializer = RejectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        correction = services.reject(
            correction_id=correction.pk, reviewer=request.user, **serializer.validated_data
        )
        return Response(CorrectionSerializer(correction).data)
