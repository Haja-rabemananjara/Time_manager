from django.db import models


class SystemSettings(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    clock_window_before_min = models.PositiveSmallIntegerField(default=30)
    clock_window_after_min = models.PositiveSmallIntegerField(default=120)
    incomplete_after_hours = models.PositiveSmallIntegerField(default=14)
    long_shift_warning_min = models.PositiveSmallIntegerField(default=570)
    punctuality_tolerance_min = models.PositiveSmallIntegerField(default=10)
    remote_notice_hours = models.PositiveSmallIntegerField(default=24)
    remote_max_days_per_week = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        default=3,
        help_text=(
            "Jours de télétravail au plus par semaine, soit 2 jours sur site obligatoires. "
            "S'applique quand personne ne valide la demande (un manager). Vide = pas de limite."
        ),
    )
    remote_requires_approval = models.BooleanField(default=False)
    default_first_reminder_min = models.PositiveSmallIntegerField(default=30)
    default_second_reminder_min = models.PositiveSmallIntegerField(default=15)
    default_clock_out_reminder_min = models.PositiveSmallIntegerField(default=15)
    anonymize_after_years = models.PositiveSmallIntegerField(
        default=5,
        help_text="Années de conservation d'un compte désactivé avant anonymisation.",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "system settings"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(id=1),
                name="systemsettings_singleton",
            ),
            models.CheckConstraint(
                condition=models.Q(remote_max_days_per_week__lte=5),
                name="systemsettings_remote_max_days_range",
            ),
        ]

    def __str__(self):
        return "System settings"

    @classmethod
    def load(cls):
        settings, _ = cls.objects.get_or_create(id=1)
        return settings
