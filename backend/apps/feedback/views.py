from drf_spectacular.utils import extend_schema
from rest_framework.generics import CreateAPIView
from rest_framework.throttling import UserRateThrottle

from apps.feedback.serializers import FeedbackCreateSerializer


class FeedbackThrottle(UserRateThrottle):
    """Enough for real remarks, not for flooding the admins."""

    scope = "feedback"
    rate = "10/hour"


class FeedbackCreateView(CreateAPIView):
    serializer_class = FeedbackCreateSerializer
    throttle_classes = [FeedbackThrottle]

    @extend_schema(
        tags=["Feedback"],
        summary="Envoyer un avis sur l'application",
        description=(
            "Tout utilisateur connecté. Catégorie bug, idée ou autre ; message de 2000 "
            "caractères au plus. Lu par les admins. 10 avis par heure."
        ),
    )
    def post(self, request, *args, **kwargs):
        return super().post(request, *args, **kwargs)

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)
