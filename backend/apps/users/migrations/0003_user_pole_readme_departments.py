from django.db import migrations, models

# Anciens pôles -> départements du README (IT, Finance, HR, Operations, Customer Service).
OLD_TO_NEW = {
    "technical": "it",
    "research_development": "it",
    "customer_support": "customer_service",
    "compliance": "finance",
    "marketing": "operations",
}
NEW_TO_OLD = {
    "it": "technical",
    "customer_service": "customer_support",
    "finance": "compliance",
    "operations": "marketing",
    "hr": "",
}


def _remap(apps, mapping):
    User = apps.get_model("users", "User")
    for old, new in mapping.items():
        User.objects.filter(pole=old).update(pole=new)


def to_readme_departments(apps, schema_editor):
    _remap(apps, OLD_TO_NEW)


def back_to_old_poles(apps, schema_editor):
    _remap(apps, NEW_TO_OLD)


class Migration(migrations.Migration):

    dependencies = [
        ('users', '0002_user_deactivated_at'),
    ]

    operations = [
        migrations.AlterField(
            model_name='user',
            name='pole',
            field=models.CharField(blank=True, choices=[('it', 'IT'), ('finance', 'Finance'), ('hr', 'HR'), ('operations', 'Operations'), ('customer_service', 'Customer Service')], default='', max_length=30),
        ),
        migrations.RunPython(to_readme_departments, back_to_old_poles),
    ]
