from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.presence.selectors import presence_for


class PresenceTodayView(APIView):
    """GET /presence/today -> presence of the accounts the caller may see."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Presence"],
        summary="Présence du jour",
        description=(
            "Statut de présence du jour pour les comptes visibles par l'appelant "
            "(mêmes règles que les plannings : admin tous, manager son équipe, "
            "employé lui-même). Statuts : office, remote, leave, unavailable, left "
            "(départ pointé), off (férié ou week-end), absent. "
            "Le motif d'une absence sensible n'est jamais renvoyé."
        ),
        responses={200: None, 401: None},
    )
    def get(self, request):
        day = timezone.localdate()
        return Response({"date": day.isoformat(), "results": presence_for(request.user, day)})
