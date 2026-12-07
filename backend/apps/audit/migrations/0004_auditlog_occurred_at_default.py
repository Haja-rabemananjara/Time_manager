import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("audit", "0003_audit_actions_and_actor_time_index"),
    ]

    operations = [
        migrations.AlterField(
            model_name="auditlog",
            name="occurred_at",
            field=models.DateTimeField(default=django.utils.timezone.now, editable=False),
        ),
    ]
