from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework_simplejwt.serializers import (
    TokenObtainPairSerializer,
    TokenObtainSerializer,
    TokenRefreshSerializer,
)
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Session
from .sessions import SessionClosed, open_session, touch


class LoginSerializer(TokenObtainPairSerializer):
    """Login email/password which enrich the token with role and email."""

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["email"] = user.email
        token["role"] = user.role
        return token

    def validate(self, attrs):
        # Checks the password and sets self.user, then opens this device's session.
        TokenObtainSerializer.validate(self, attrs)
        refresh = open_session(self.user, self.context["request"])
        return {"refresh": str(refresh), "access": str(refresh.access_token)}


class RefreshSerializer(TokenRefreshSerializer):
    """The usual rotation, refused once the session was closed elsewhere."""

    def validate(self, attrs):
        if not touch(RefreshToken(attrs["refresh"]).get("sid")):
            raise SessionClosed
        return super().validate(attrs)


class MicrosoftLoginSerializer(serializers.Serializer):
    """id_token from Microsoft in, the usual PrimeBank tokens out."""

    id_token = serializers.CharField(write_only=True)
    access = serializers.CharField(read_only=True)
    refresh = serializers.CharField(read_only=True)


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, validators=[validate_password])


class SessionSerializer(serializers.ModelSerializer):
    current = serializers.SerializerMethodField()

    class Meta:
        model = Session
        fields = ("id", "device", "created_at", "last_seen_at", "current")

    def get_current(self, session) -> bool:
        return str(session.id) == self.context.get("sid")


class ClosedCountSerializer(serializers.Serializer):
    closed = serializers.IntegerField()
