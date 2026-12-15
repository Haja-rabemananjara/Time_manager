from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from apps.users.models import User, UserPreferences


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "first_name",
            "last_name",
            "phone",
            "role",
            "pole",
            "is_active",
            "avatar",
            "date_joined",
        ]
        read_only_fields = fields


class UserCreateSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True,
        required=False,
        validators=[validate_password],
    )

    class Meta:
        model = User
        fields = [
            "email",
            "first_name",
            "last_name",
            "phone",
            "role",
            "pole",
            "password",
        ]

    def validate_email(self, value):
        value = value.lower()
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("Un compte existe déjà avec cet email.")
        return value

    def validate_role(self, value):
        actor = self.context["request"].user
        if value != User.Role.EMPLOYEE and actor.role != User.Role.ADMIN:
            raise serializers.ValidationError("Seul un administrateur peut attribuer ce rôle.")
        return value


class UserUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["first_name", "last_name", "phone", "pole", "role", "is_active"]

    def validate(self, attrs):
        if self.instance.deleted_at is not None:
            raise serializers.ValidationError(
                "Ce compte est anonymisé et ne peut plus être modifié."
            )
        actor = self.context["request"].user
        reserved = []
        if actor.role != User.Role.ADMIN:
            reserved += ["role", "is_active"]
        if actor.role == User.Role.EMPLOYEE:
            reserved += ["pole"]
        for field in reserved:
            if field in attrs and attrs[field] != getattr(self.instance, field):
                raise serializers.ValidationError(
                    {field: "Vous n'avez pas le droit de modifier ce champ."}
                )
        return attrs


class MeUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["first_name", "last_name", "phone"]


class PreferencesSerializer(serializers.ModelSerializer):
    """How the app looks for the signed-in person."""

    font_scale = serializers.ChoiceField(
        choices=[90, 100, 115, 130],
        help_text="Taille du texte, en pourcentage de la taille normale.",
    )
    has_wallpaper_image = serializers.SerializerMethodField(
        help_text="Vrai si une image a été importée (GET /users/me/wallpaper/)."
    )

    class Meta:
        model = UserPreferences
        fields = ["theme", "font_scale", "reduce_motion", "wallpaper", "has_wallpaper_image"]

    def get_has_wallpaper_image(self, preferences) -> bool:
        return bool(preferences.wallpaper_image)

    def validate_wallpaper(self, value):
        has_image = self.instance is not None and bool(self.instance.wallpaper_image)
        if value == UserPreferences.Wallpaper.CUSTOM and not has_image:
            raise serializers.ValidationError("Importez d'abord une image.")
        return value


class WallpaperUploadSerializer(serializers.Serializer):
    image = serializers.FileField(help_text="JPG, PNG ou WebP, 5 Mo max, 1280 x 720 px min.")
