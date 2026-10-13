from rest_framework_simplejwt.views import TokenObtainPairView

from .serializers import LoginSerializer


class LoginView(TokenObtainPairView):
    """
    POST email + password -> return a pair {access, refresh}.
    """

    serializer_class = LoginSerializer