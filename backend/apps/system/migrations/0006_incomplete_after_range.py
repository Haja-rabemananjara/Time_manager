from django.db import migrations, models
from django.db.models import F, Q


def keep_in_range(apps, schema_editor):
    """Moves a saved delay into 12-24 h, above the daily maximum, before the check."""
    SystemSettings = apps.get_model("system", "SystemSettings")
    for settings in SystemSettings.objects.all():
        delay = min(24, max(settings.incomplete_after_hours, 12, settings.daily_max_hours + 1))
        if delay != settings.incomplete_after_hours:
            settings.incomplete_after_hours = delay
            settings.save(update_fields=["incomplete_after_hours"])


class Migration(migrations.Migration):
    dependencies = [
        ("system", "0005_anonymize_after_range"),
    ]

    operations = [
        migrations.AlterField(
            model_name="systemsettings",
            name="incomplete_after_hours",
            field=models.PositiveSmallIntegerField(
                default=14,
                help_text=(
                    "Heures après lesquelles un pointage ouvert depuis la veille est marqué "
                    "incomplet, de 12 à 24 h et toujours plus que le travail maximal sur une "
                    "journée."
                ),
            ),
        ),
        migrations.RunPython(keep_in_range, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="systemsettings",
            constraint=models.CheckConstraint(
                condition=Q(incomplete_after_hours__gte=12, incomplete_after_hours__lte=24),
                name="systemsettings_incomplete_after_range",
            ),
        ),
        migrations.AddConstraint(
            model_name="systemsettings",
            constraint=models.CheckConstraint(
                condition=Q(incomplete_after_hours__gt=F("daily_max_hours")),
                name="systemsettings_incomplete_after_daily_max",
            ),
        ),
    ]
