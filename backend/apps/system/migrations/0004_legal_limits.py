from django.db import migrations, models
from django.db.models import F, Q


class Migration(migrations.Migration):
    dependencies = [
        ("system", "0003_remote_max_days_default"),
    ]

    operations = [
        migrations.AddField(
            model_name="systemsettings",
            name="daily_max_hours",
            field=models.PositiveSmallIntegerField(
                default=10,
                help_text="Travail maximal sur une journée, en heures (loi : 10 h, 12 h par accord).",
            ),
        ),
        migrations.AddField(
            model_name="systemsettings",
            name="weekly_max_hours",
            field=models.PositiveSmallIntegerField(
                default=48,
                help_text="Travail maximal sur une semaine, en heures (loi : 48 h).",
            ),
        ),
        migrations.AddField(
            model_name="systemsettings",
            name="weekly_average_max_hours",
            field=models.PositiveSmallIntegerField(
                default=44,
                help_text="Moyenne maximale sur 12 semaines, en heures (loi : 44 h, 46 h par accord).",
            ),
        ),
        migrations.AddField(
            model_name="systemsettings",
            name="daily_rest_hours",
            field=models.PositiveSmallIntegerField(
                default=11,
                help_text="Repos minimal entre deux journées, en heures (loi : 11 h, 9 h par accord).",
            ),
        ),
        migrations.AddField(
            model_name="systemsettings",
            name="weekly_rest_hours",
            field=models.PositiveSmallIntegerField(
                default=35,
                help_text="Repos hebdomadaire minimal d'affilée, en heures (loi : 35 h).",
            ),
        ),
        migrations.AddConstraint(
            model_name="systemsettings",
            constraint=models.CheckConstraint(
                condition=Q(daily_max_hours__gte=1, daily_max_hours__lte=12),
                name="systemsettings_daily_max_range",
            ),
        ),
        migrations.AddConstraint(
            model_name="systemsettings",
            constraint=models.CheckConstraint(
                condition=Q(weekly_max_hours__gte=1, weekly_max_hours__lte=48),
                name="systemsettings_weekly_max_range",
            ),
        ),
        migrations.AddConstraint(
            model_name="systemsettings",
            constraint=models.CheckConstraint(
                condition=Q(weekly_average_max_hours__gte=1, weekly_average_max_hours__lte=46),
                name="systemsettings_weekly_average_range",
            ),
        ),
        migrations.AddConstraint(
            model_name="systemsettings",
            constraint=models.CheckConstraint(
                condition=Q(weekly_average_max_hours__lte=F("weekly_max_hours")),
                name="systemsettings_average_within_weekly_max",
            ),
        ),
        migrations.AddConstraint(
            model_name="systemsettings",
            constraint=models.CheckConstraint(
                condition=Q(daily_rest_hours__gte=9, daily_rest_hours__lte=24),
                name="systemsettings_daily_rest_range",
            ),
        ),
        migrations.AddConstraint(
            model_name="systemsettings",
            constraint=models.CheckConstraint(
                condition=Q(weekly_rest_hours__gte=35, weekly_rest_hours__lte=72),
                name="systemsettings_weekly_rest_range",
            ),
        ),
    ]
