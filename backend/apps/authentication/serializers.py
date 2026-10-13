from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer


class LoginSerializer(TokenObtainPairSerializer):
    """Login email/password qui enrichit le jeton avec le rôle et l'email."""

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["email"] = user.email
        token["role"] = user.role
        return token


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()
