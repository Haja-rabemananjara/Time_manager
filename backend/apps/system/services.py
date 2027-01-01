"""Changes to the company settings, written to the audit log."""

from django.db import transaction

from apps.audit.services import record
from apps.system.models import SystemSettings


@transaction.atomic
def update_settings(*, actor, **changes):
    """Saves the changed settings and journals their names, never their values."""
    settings = SystemSettings.load()
    changed = sorted(field for field, value in changes.items() if getattr(settings, field) != value)
    if changed:
        for field in changed:
            setattr(settings, field, changes[field])
        settings.save()
        record(
            actor=actor,
            action="settings_changed",
            entity_type="SystemSettings",
            entity_id=None,
            details={"fields": changed},
        )
    return settings
