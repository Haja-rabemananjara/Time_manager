from django.db import models
from django.db.models import F, Q


class SystemSettings(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    clock_window_before_min = models.PositiveSmallIntegerField(default=30)
    clock_window_after_min = models.PositiveSmallIntegerField(default=120)
    incomplete_after_hours = models.PositiveSmallIntegerField(
        default=14,
        help_text=(
            "Heures après lesquelles un pointage ouvert depuis la veille est marqué incomplet, "
            "de 12 à 24 h et toujours plus que le travail maximal sur une journée."
        ),
    )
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
        help_text=(
            "Années de conservation d'un compte désactivé avant anonymisation, de 1 (Code du "
            "travail) à 5 (CNIL). Durée à valider avec le DPO."
        ),
    )
    # Labour law thresholds (French law by default). A company agreement may
    # only move them within the ranges the Code du travail allows.
    daily_max_hours = models.PositiveSmallIntegerField(
        default=10,
        help_text="Travail maximal sur une journée, en heures (loi : 10 h, 12 h par accord).",
    )
    weekly_max_hours = models.PositiveSmallIntegerField(
        default=48,
        help_text="Travail maximal sur une semaine, en heures (loi : 48 h).",
    )
    weekly_average_max_hours = models.PositiveSmallIntegerField(
        default=44,
        help_text="Moyenne maximale sur 12 semaines, en heures (loi : 44 h, 46 h par accord).",
    )
    daily_rest_hours = models.PositiveSmallIntegerField(
        default=11,
        help_text="Repos minimal entre deux journées, en heures (loi : 11 h, 9 h par accord).",
    )
    weekly_rest_hours = models.PositiveSmallIntegerField(
        default=35,
        help_text="Repos hebdomadaire minimal d'affilée, en heures (loi : 35 h).",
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
            models.CheckConstraint(
                condition=Q(anonymize_after_years__gte=1, anonymize_after_years__lte=5),
                name="systemsettings_anonymize_after_range",
            ),
            models.CheckConstraint(
                condition=Q(daily_max_hours__gte=1, daily_max_hours__lte=12),
                name="systemsettings_daily_max_range",
            ),
            models.CheckConstraint(
                condition=Q(weekly_max_hours__gte=1, weekly_max_hours__lte=48),
                name="systemsettings_weekly_max_range",
            ),
            models.CheckConstraint(
                condition=Q(weekly_average_max_hours__gte=1, weekly_average_max_hours__lte=46),
                name="systemsettings_weekly_average_range",
            ),
            models.CheckConstraint(
                condition=Q(weekly_average_max_hours__lte=F("weekly_max_hours")),
                name="systemsettings_average_within_weekly_max",
            ),
            models.CheckConstraint(
                condition=Q(daily_rest_hours__gte=9, daily_rest_hours__lte=24),
                name="systemsettings_daily_rest_range",
            ),
            models.CheckConstraint(
                condition=Q(weekly_rest_hours__gte=35, weekly_rest_hours__lte=72),
                name="systemsettings_weekly_rest_range",
            ),
            models.CheckConstraint(
                condition=Q(incomplete_after_hours__gte=12, incomplete_after_hours__lte=24),
                name="systemsettings_incomplete_after_range",
            ),
            models.CheckConstraint(
                condition=Q(incomplete_after_hours__gt=F("daily_max_hours")),
                name="systemsettings_incomplete_after_daily_max",
            ),
        ]

    def __str__(self):
        return "System settings"

    @classmethod
    def load(cls):
        settings, _ = cls.objects.get_or_create(id=1)
        return settings
