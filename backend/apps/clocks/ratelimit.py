from django.utils.decorators import method_decorator
from django_ratelimit.core import get_usage
from django_ratelimit.decorators import ratelimit
from django_ratelimit.exceptions import Ratelimited
from rest_framework import status
from rest_framework.response import Response

CLOCK_RATE = "10/m"
CLOCK_GROUP = "clocks"

# Pointage d'arrivée et de départ partagent le même compteur, par utilisateur.
clock_ratelimit = method_decorator(
    ratelimit(group=CLOCK_GROUP, key="user", rate=CLOCK_RATE, method="POST"),
    name="post",
)


class ClockRateLimitMixin:
    """Turns the Ratelimited exception into a 429 with the seconds left."""

    def handle_exception(self, exc):
        if isinstance(exc, Ratelimited):
            usage = get_usage(
                self.request, group=CLOCK_GROUP, key="user", rate=CLOCK_RATE, method="POST"
            )
            seconds = max(usage["time_left"], 1)
            return Response(
                {
                    "error": {
                        "code": "throttled",
                        "message": f"Trop de pointages, réessayez dans {seconds} secondes",
                    }
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
                headers={"Retry-After": str(seconds)},
            )
        return super().handle_exception(exc)
