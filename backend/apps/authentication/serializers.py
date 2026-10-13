from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from django.contrib.auth.password_validation import validate_password


class LoginSerializer(TokenObtainPairSerializer):
    """Login email/password which enrich the token with role and email."""

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["email"] = user.email
        token["role"] = user.role
        return token


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()
<<<<<<< HEAD
=======
    
class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, validators=[validate_password])
>>>>>>> origin/develop
