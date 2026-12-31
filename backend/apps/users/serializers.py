from django.contrib.auth.password_validation import validate_password
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.system.models import SystemSettings
from apps.users.models import User, UserPreferences
from apps.users.phone import clean_phone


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


class PhoneMixin(serializers.Serializer):
    """Every form that takes a phone number checks it the same way."""

    def validate_phone(self, value) -> str:
        return clean_phone(value)


class UserCreateSerializer(PhoneMixin, serializers.ModelSerializer):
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


class UserUpdateSerializer(PhoneMixin, serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["email", "first_name", "last_name", "phone", "pole", "role", "is_active"]
        # validate_email checks that the address is free, with its own message.
        extra_kwargs = {"email": {"validators": []}}

    def validate_email(self, value):
        if value.lower() == self.instance.email.lower():
            return self.instance.email
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("Un compte existe déjà avec cet email.")
        return value.lower()

    def validate(self, attrs):
        if self.instance.deleted_at is not None:
            raise serializers.ValidationError(
                "Ce compte est anonymisé et ne peut plus être modifié."
            )
        actor = self.context["request"].user
        reserved = []
        if actor.role != User.Role.ADMIN:
            reserved += ["email", "role", "is_active"]
        if actor.role == User.Role.EMPLOYEE:
            reserved += ["pole"]
        for field in reserved:
            if field in attrs and attrs[field] != getattr(self.instance, field):
                raise serializers.ValidationError(
                    {field: "Vous n'avez pas le droit de modifier ce champ."}
                )
        new_role = attrs.get("role", self.instance.role)
        if new_role != self.instance.role:
            if self.instance.pk == actor.pk:
                raise serializers.ValidationError(
                    {"role": "Vous ne pouvez pas modifier votre propre rôle."}
                )
            if new_role == User.Role.EMPLOYEE and self.instance.managed_teams.exists():
                raise serializers.ValidationError(
                    {"role": "Réassignez d'abord les équipes dirigées par cet utilisateur."}
                )
        return attrs


class MeUpdateSerializer(PhoneMixin, serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["first_name", "last_name", "phone"]


class ReminderDefaultsSerializer(serializers.Serializer):
    first = serializers.IntegerField()
    second = serializers.IntegerField()
    clock_out = serializers.IntegerField()


def _delay(help_text):
    return serializers.IntegerField(
        min_value=1, max_value=240, allow_null=True, required=False, help_text=help_text
    )


class PreferencesSerializer(serializers.ModelSerializer):
    """How the app looks and what the signed-in person is reminded of."""

    font_scale = serializers.ChoiceField(
        choices=[90, 100, 115, 130],
        help_text="Taille du texte, en pourcentage de la taille normale.",
    )
    has_wallpaper_image = serializers.SerializerMethodField(
        help_text="Vrai si une image a été importée (GET /users/me/wallpaper/)."
    )
    first_clock_in_reminder_min = _delay(
        "Premier rappel d'arrivée, en minutes avant le début. Vide = valeur de l'entreprise."
    )
    second_clock_in_reminder_min = _delay(
        "Second rappel d'arrivée, plus proche du début. Vide = valeur de l'entreprise."
    )
    clock_out_reminder_min = _delay(
        "Rappel de départ, en minutes avant la fin. Vide = valeur de l'entreprise."
    )
    reminder_defaults = serializers.SerializerMethodField(
        help_text="Délais de l'entreprise, utilisés quand un délai personnel est vide."
    )

    class Meta:
        model = UserPreferences
        fields = [
            "theme",
            "font_scale",
            "reduce_motion",
            "language",
            "wallpaper",
            "has_wallpaper_image",
            "reminders_enabled",
            "first_clock_in_reminder_min",
            "second_clock_in_reminder_min",
            "clock_out_reminder_min",
            "reminder_defaults",
            "channel_email",
        ]

    def get_has_wallpaper_image(self, preferences) -> bool:
        return bool(preferences.wallpaper_image)

    @extend_schema_field(ReminderDefaultsSerializer)
    def get_reminder_defaults(self, preferences):
        company = SystemSettings.load()
        return {
            "first": company.default_first_reminder_min,
            "second": company.default_second_reminder_min,
            "clock_out": company.default_clock_out_reminder_min,
        }

    def validate(self, attrs):
        """The second clock-in reminder must come after the first one."""
        company = self.get_reminder_defaults(self.instance)

        def chosen(field, fallback):
            if field in attrs:
                value = attrs[field]
            else:
                value = getattr(self.instance, field, None)
            return fallback if value is None else value

        first = chosen("first_clock_in_reminder_min", company["first"])
        second = chosen("second_clock_in_reminder_min", company["second"])
        if second >= first:
            raise serializers.ValidationError(
                {
                    "second_clock_in_reminder_min": (
                        "Le second rappel doit arriver plus près du début que le premier."
                    )
                }
            )
        return attrs

    def validate_wallpaper(self, value):
        has_image = self.instance is not None and bool(self.instance.wallpaper_image)
        if value == UserPreferences.Wallpaper.CUSTOM and not has_image:
            raise serializers.ValidationError("Importez d'abord une image.")
        return value


class WallpaperUploadSerializer(serializers.Serializer):
    image = serializers.FileField(help_text="JPG, PNG ou WebP, 5 Mo max, 1280 x 720 px min.")


class ImportUploadSerializer(serializers.Serializer):
    file = serializers.FileField(help_text="CSV UTF-8, 1 Mo max.")


class ImportErrorSerializer(serializers.Serializer):
    line = serializers.IntegerField()
    field = serializers.CharField(allow_null=True)
    message = serializers.CharField()


class ImportReportSerializer(serializers.Serializer):
    created = serializers.IntegerField()
    errors = ImportErrorSerializer(many=True)
