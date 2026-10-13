from typing import cast

from django.utils.decorators import method_decorator
from django_ratelimit.decorators import ratelimit
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from .serializers import LoginSerializer, LogoutSerializer, ChangePasswordSerializer
from .services import change_password

def login_ratelimit_key(group, request):
    """Rate limiting key : (IP + email). We block this specific pair,
    not the entire IP or the email alone."""
    ip = request.META.get("REMOTE_ADDR", "")
    email = request.data.get("email", "")
    return f"{ip}:{email}"


@method_decorator(
    ratelimit(key=login_ratelimit_key, rate="5/10m", method="POST", block=False),
    name="post",
)
class LoginView(TokenObtainPairView):
    """
    POST email + password -> return a pair {access, refresh}.
    Rate limited: 5 attempts / 10 min per (IP + email) -> 429.
    """

    serializer_class = LoginSerializer

    def post(self, request, *args, **kwargs):
        was_limited = getattr(request, "limited", False)
        if was_limited:
            return Response(
                {"detail": "Too many login attempts. Try again later.",
                 "code": "ratelimited"},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        return super().post(request, *args, **kwargs)


class LogoutView(APIView):
    """
    POST refresh -> blacklist this refresh.
    The user is logged out.
    """

    permission_classes = [IsAuthenticated]
    serializer_class = LogoutSerializer

    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = cast("dict[str, str]", serializer.validated_data)
        refresh = data["refresh"]

        try:
            token = RefreshToken(refresh)  # pyright: ignore[reportArgumentType]
            token.blacklist()
        except TokenError:
            raise ValidationError("Invalid or expired token.")

        return Response(status=status.HTTP_205_RESET_CONTENT)
<<<<<<< HEAD
=======
    
class ChangePasswordView(APIView):
    """POST old_password + new_password -> change the connected user password"""

    permission_classes = [IsAuthenticated]
    serializer_class = ChangePasswordSerializer

    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = cast("dict[str, str]", serializer.validated_data)

        change_password(
            user=request.user,
            old_password=data["old_password"],
            new_password=data["new_password"],
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
>>>>>>> origin/develop
