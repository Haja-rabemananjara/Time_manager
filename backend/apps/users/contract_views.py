from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.schedules.selectors import visible_users
from apps.users import contract_services
from apps.users.contract_serializers import (
    WorkContractCreateSerializer,
    WorkContractSerializer,
)
from apps.users.models import WorkContract
from core.pagination import StandardPagination
from core.permissions import IsAdmin


class ContractFilterSerializer(serializers.Serializer):
    user = serializers.UUIDField(required=False)


@extend_schema_view(
    list=extend_schema(
        tags=["Contracts"],
        summary="Lister les contrats (volume horaire)",
        description=(
            "Admin : tous. Manager : les siens et ceux des membres de ses équipes. "
            "Employé : les siens. Les contrats terminés restent visibles (historique)."
        ),
        parameters=[ContractFilterSerializer],
    ),
    retrieve=extend_schema(tags=["Contracts"], summary="Détail d'un contrat"),
    create=extend_schema(
        tags=["Contracts"],
        summary="Changer le volume horaire (admin)",
        description=(
            "Crée un nouveau contrat et ferme le contrat en cours la veille. "
            "Un changement ne peut pas commencer dans le passé : l'historique n'est "
            "jamais réécrit. Le premier contrat d'un employé peut commencer à toute date."
        ),
        request=WorkContractCreateSerializer,
        responses={201: WorkContractSerializer, 400: None, 403: None},
    ),
)
class WorkContractViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    pagination_class = StandardPagination

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return WorkContract.objects.none()
        contracts = WorkContract.objects.select_related("user").filter(
            user__in=visible_users(self.request.user)
        )
        if self.action == "list":
            params = ContractFilterSerializer(data=self.request.query_params)
            params.is_valid(raise_exception=True)
            if "user" in params.validated_data:
                contracts = contracts.filter(user_id=params.validated_data["user"])
        return contracts

    def get_permissions(self):
        if self.action == "create":
            return [IsAdmin()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action == "create":
            return WorkContractCreateSerializer
        return WorkContractSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            contract = contract_services.start_contract(
                actor=request.user, **serializer.validated_data
            )
        except contract_services.ContractDateError as error:
            raise serializers.ValidationError({"start_date": str(error)})
        data = WorkContractSerializer(contract).data
        return Response(data, status=status.HTTP_201_CREATED)
