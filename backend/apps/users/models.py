import uuid

from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.db import models

from apps.users.managers import UserManager


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        EMPLOYEE = "employee", "Employee"
        MANAGER = "manager", "Manager"
        ADMIN = "admin", "Admin"

    class Pole(models.TextChoices):
        IT = "it", "IT"
        FINANCE = "finance", "Finance"
        HR = "hr", "HR"
        OPERATIONS = "operations", "Operations"
        CUSTOMER_SERVICE = "customer_service", "Customer Service"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    first_name = models.CharField(max_length=150)
    last_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20, blank=True, default="")
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.EMPLOYEE,
    )
    pole = models.CharField(
        max_length=30,
        choices=Pole.choices,
        blank=True,
        default="",
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(auto_now_add=True)

    microsoft_id = models.CharField(
        max_length=64,
        unique=True,
        null=True,
        blank=True,
        help_text="Identifiant Microsoft Entra ID, rempli au premier login Microsoft.",
    )
    avatar = models.ImageField(
        upload_to="avatars/",
        null=True,
        blank=True,
        help_text="Photo de profil : 2 Mo max, JPG/PNG/WebP, redimensionnée en 256 px.",
    )
    deactivated_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Date de désactivation. Point de départ du délai avant anonymisation.",
    )
    deleted_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Date d'anonymisation (RGPD). Vide = compte actif.",
    )

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["first_name", "last_name"]

    class Meta:
        ordering = ["last_name", "first_name"]

    def __str__(self):
        return f"{self.first_name} {self.last_name} ({self.email})"


class UserPreferences(models.Model):
    class Theme(models.TextChoices):
        LIGHT = "light", "Light"
        DARK = "dark", "Dark"
        SYSTEM = "system", "System"

    class Density(models.TextChoices):
        COMFORTABLE = "comfortable", "Comfortable"
        COMPACT = "compact", "Compact"

    class Language(models.TextChoices):
        FR = "fr", "Français"
        EN = "en", "English"

    class TimeFormat(models.TextChoices):
        H24 = "h24", "24 h"
        H12 = "h12", "12 h"

    class Wallpaper(models.TextChoices):
        NONE = "none", "Aucun"
        AURORA = "aurora", "Aurore"
        FOREST = "forest", "Forêt"
        LAGOON = "lagoon", "Lagon"
        DUNE = "dune", "Dune"
        NIGHT = "night", "Nuit"
        CUSTOM = "custom", "Mon image"

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        primary_key=True,
        related_name="preferences",
    )
    theme = models.CharField(max_length=10, choices=Theme.choices, default=Theme.SYSTEM)
    font_scale = models.PositiveSmallIntegerField(default=100)
    reduce_motion = models.BooleanField(default=False)
    wallpaper = models.CharField(
        max_length=20,
        choices=Wallpaper.choices,
        default=Wallpaper.NONE,
        help_text="Fond d'écran choisi dans le catalogue, ou custom pour l'image importée.",
    )
    wallpaper_image = models.ImageField(
        upload_to="wallpapers/",
        null=True,
        blank=True,
        help_text="Image importée : relue et réenregistrée en WebP, 2560 px de large max.",
    )
    high_contrast = models.BooleanField(default=False)
    density = models.CharField(
        max_length=15,
        choices=Density.choices,
        default=Density.COMFORTABLE,
    )
    default_page = models.CharField(max_length=50, default="dashboard")
    time_format = models.CharField(
        max_length=5,
        choices=TimeFormat.choices,
        default=TimeFormat.H24,
    )
    week_start = models.PositiveSmallIntegerField(
        default=1,
        help_text="1 = lundi, 7 = dimanche.",
    )
    timezone = models.CharField(max_length=64, default="Europe/Paris")
    language = models.CharField(max_length=10, choices=Language.choices, default=Language.FR)
    reminders_enabled = models.BooleanField(default=True)
    first_clock_in_reminder_min = models.PositiveSmallIntegerField(null=True, blank=True)
    second_clock_in_reminder_min = models.PositiveSmallIntegerField(null=True, blank=True)
    clock_out_reminder_min = models.PositiveSmallIntegerField(null=True, blank=True)
    channel_push = models.BooleanField(default=False)
    channel_email = models.BooleanField(default=True)
    channel_in_app = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "user preferences"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(
                    second_clock_in_reminder_min__lt=models.F("first_clock_in_reminder_min")
                ),
                name="userpreferences_second_reminder_closer",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(channel_push=True)
                    | models.Q(channel_email=True)
                    | models.Q(channel_in_app=True)
                ),
                name="userpreferences_at_least_one_channel",
            ),
            models.CheckConstraint(
                condition=models.Q(font_scale__in=[90, 100, 115, 130]),
                name="userpreferences_font_scale_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(language__in=["fr", "en"]),
                name="userpreferences_language_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(week_start__in=[1, 7]),
                name="userpreferences_week_start_valid",
            ),
        ]

    def __str__(self):
        return f"Preferences of {self.user}"


class WorkContract(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="contracts",
    )
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True, help_text="Vide = contrat en cours.")
    weekly_hours = models.DecimalField(max_digits=4, decimal_places=2)

    class Meta:
        ordering = ["user", "-start_date"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(weekly_hours__gt=0) & models.Q(weekly_hours__lte=48),
                name="workcontract_weekly_hours_range",
            ),
            models.CheckConstraint(
                condition=models.Q(end_date__gte=models.F("start_date")),
                name="workcontract_end_after_start",
            ),
            models.UniqueConstraint(
                fields=["user"],
                condition=models.Q(end_date__isnull=True),
                name="workcontract_one_open_per_user",
            ),
        ]

    def __str__(self):
        return f"{self.user} - {self.weekly_hours} h ({self.start_date})"
