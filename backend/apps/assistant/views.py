from django.conf import settings
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from apps.assistant import agent
from apps.assistant.serializers import (
    AssistantAnswerSerializer,
    AssistantQuestionSerializer,
    AssistantStatusSerializer,
)
from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.teams.models import Team
from apps.users.models import User
from core.permissions import IsManager


class AssistantDisabled(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "L'assistant n'est pas configuré."
    default_code = "assistant_disabled"


class AssistantThrottle(UserRateThrottle):
    """The quota of the provider is shared by everyone."""

    scope = "assistant"
    rate = "30/hour"


class AssistantView(APIView):
    permission_classes = [IsManager]

    def get_throttles(self):
        return [AssistantThrottle()] if self.request.method == "POST" else []

    @extend_schema(
        tags=["Assistant"],
        summary="L'assistant est-il disponible ?",
        responses={200: AssistantStatusSerializer, 403: None},
    )
    def get(self, request):
        return Response({"enabled": bool(settings.ASSISTANT_API_KEY)})

    @extend_schema(
        tags=["Assistant"],
        summary="Poser une question sur les heures d'une équipe",
        description=(
            "Admin : toute équipe. Manager : ses équipes (403 sinon). Lecture seule : les "
            "chiffres viennent des mêmes services que les rapports. Les noms sont remplacés "
            "par des codes avant d'être envoyés au fournisseur d'IA, et les motifs d'absence "
            "ne le sont jamais. La conversation n'est pas enregistrée ; l'usage est "
            "journalisé, sans la question. 30 questions par heure."
        ),
        request=AssistantQuestionSerializer,
        responses={
            200: AssistantAnswerSerializer,
            400: None,
            403: None,
            404: None,
            429: None,
            503: None,
        },
    )
    def post(self, request):
        if not settings.ASSISTANT_API_KEY:
            raise AssistantDisabled()
        params = AssistantQuestionSerializer(data=request.data)
        params.is_valid(raise_exception=True)
        team = get_object_or_404(Team, pk=params.validated_data["team"])
        if request.user.role != User.Role.ADMIN and team.manager_id != request.user.id:
            raise PermissionDenied("Vous ne gérez pas cette équipe.")

        # Before the call: figures leave even if no answer comes back.
        record(
            actor=request.user,
            action=AuditLog.Action.ASSISTANT_ASKED,
            entity_type="Assistant",
            entity_id=team.id,
            details={"scope": "team"},
        )
        answer = agent.ask(team, params.validated_data["messages"])
        return Response(AssistantAnswerSerializer(answer).data)
