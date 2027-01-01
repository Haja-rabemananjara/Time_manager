import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("clocks", "0002_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="kiosk",
            name="totp_secret",
            field=models.CharField(max_length=255),
        ),
        migrations.AddField(
            model_name="clock",
            name="clock_out_kiosk",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="clock_outs",
                to="clocks.kiosk",
            ),
        ),
        migrations.AddField(
            model_name="clock",
            name="clock_out_source",
            field=models.CharField(
                blank=True,
                choices=[("manual", "Manual"), ("qr", "QR code"), ("badge", "Badge")],
                max_length=10,
                null=True,
            ),
        ),
        migrations.AddConstraint(
            model_name="clock",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    models.Q(("clock_out_source", "qr"), _negated=True),
                    ("clock_out_kiosk__isnull", False),
                    _connector="OR",
                ),
                name="clock_out_qr_requires_kiosk",
            ),
        ),
    ]
