from typing import Any, cast

from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from .serializers import LoginSerializer, LogoutSerializer


class LoginView(TokenObtainPairView):
    """
    POST email + password -> return a pair {access, refresh}.
    """

    serializer_class = LoginSerializer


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
            token = RefreshToken(refresh) # pyright: ignore[reportArgumentType]
            token.blacklist()
        except TokenError:
            raise ValidationError("Invalid or expired token.")

        return Response(status=status.HTTP_205_RESET_CONTENT)