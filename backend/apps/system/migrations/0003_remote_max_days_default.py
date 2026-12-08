from django.db import migrations, models


def set_the_limit(apps, schema_editor):
    """Two days on site are now required: at most three remote days a week."""
    SystemSettings = apps.get_model("system", "SystemSettings")
    SystemSettings.objects.filter(remote_max_days_per_week__isnull=True).update(
        remote_max_days_per_week=3
    )


class Migration(migrations.Migration):
    dependencies = [
        ("system", "0002_systemsettings_anonymize_after_years"),
    ]

    operations = [
        migrations.AlterField(
            model_name="systemsettings",
            name="remote_max_days_per_week",
            field=models.PositiveSmallIntegerField(
                blank=True,
                default=3,
                help_text=(
                    "Jours de télétravail au plus par semaine, soit 2 jours sur site "
                    "obligatoires. S'applique quand personne ne valide la demande (un "
                    "manager). Vide = pas de limite."
                ),
                null=True,
            ),
        ),
        migrations.RunPython(set_the_limit, migrations.RunPython.noop),
    ]
