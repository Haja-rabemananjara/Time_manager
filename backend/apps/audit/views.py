from typing import cast

from drf_spectacular.utils import extend_schema
from rest_framework.generics import ListAPIView

from apps.audit.selectors import explanations_for, get_audit_logs, names_for
from apps.audit.serializers import AuditLogQuerySerializer, AuditLogSerializer
from core.pagination import StandardPagination
from core.permissions import IsAdmin


class AuditLogListView(ListAPIView):
    """GET /audit -> the audit log, filtered and paginated (admins only)."""

    permission_classes = [IsAdmin]
    serializer_class = AuditLogSerializer
    pagination_class = StandardPagination

    @extend_schema(
        tags=["Audit"],
        summary="Journal d'audit",
        description=(
            "Liste paginée du journal d'audit, du plus récent au plus ancien. "
            "Filtres facultatifs : ?from=&to= (dates AAAA-MM-JJ, incluses, "
            "heure de Paris), ?actor= (UUID de l'auteur), ?action= (type "
            "d'action). Réservé aux administrateurs."
        ),
        parameters=[AuditLogQuerySerializer],
        responses={
            200: AuditLogSerializer(many=True),
            400: None,
            401: None,
            403: None,
        },
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(self.filter_queryset(self.get_queryset()))
        lines = list(page or [])
        context = {
            **self.get_serializer_context(),
            "names": names_for(lines),
            "explanations": explanations_for(lines),
        }
        data = self.get_serializer_class()(lines, many=True, context=context).data
        return self.get_paginated_response(data)

    def get_queryset(self):  # pyright: ignore[reportIncompatibleMethodOverride]
        query = AuditLogQuerySerializer(data=self.request.query_params)
        query.is_valid(raise_exception=True)
        data = cast(dict, query.validated_data)
        return get_audit_logs(
            date_from=data.get("from"),
            date_to=data.get("to"),
            actor=data.get("actor"),
            action=data.get("action"),
        )
