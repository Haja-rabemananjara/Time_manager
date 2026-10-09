import uuid

from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.db import models

from users.managers import UserManager


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        EMPLOYEE = "employee", "Employee"
        MANAGER = "manager", "Manager"
        ADMIN = "admin", "Admin"

    class Pole(models.TextChoices):
        TECHNICAL = "technical", "Technical"
        CUSTOMER_SUPPORT = "customer_support", "Customer Support"
        COMPLIANCE = "compliance", "Compliance"
        MARKETING = "marketing", "Marketing"
        RESEARCH_DEVELOPMENT = "research_development", "R&D"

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