"""Single entry point for writing the audit log.

Every audited action goes through record(). The payload is checked against
an allow-list per entity type: an unknown key is an error, a forbidden key is
an error even if someone adds it to the allow-list by mistake, and nested
structures are refused so that a raw diff can never slip in.
"""

from apps.audit.models import AuditLog

# Keys allowed in 'details', per entity_type. Values are identifiers, dates,
# enum labels or field *names*: never the content of a personal field.
ALLOWED_DETAILS = {
    "User": {"role", "from", "to", "is_active", "fields"},
    "WorkContract": {"user", "weekly_hours", "start_date"},
    "Team": {"manager", "from", "to", "user", "change", "fields"},
    "Absence": {"user", "change", "start_date", "end_date"},
    "Schedule": {"user", "change"},
    "ScheduleTemplate": {"user", "change"},
    "CorrectionRequest": {"decision", "original_clock", "resulting_clock"},
}

# Never allowed, whatever the allow-list says (matched inside the key name).
FORBIDDEN_KEYS = ("password", "email", "phone", "reason", "hash")


class AuditPayloadError(ValueError):
    """The audit line is invalid: unknown action, entity or payload key."""


def _is_structured(value):
    """True for a mapping, or a list holding mappings or lists (a raw diff)."""
    if isinstance(value, dict):
        return True
    return isinstance(value, (list, tuple)) and any(
        isinstance(item, (dict, list, tuple)) for item in value
    )


def _check_details(entity_type, details):
    allowed = ALLOWED_DETAILS.get(entity_type)
    if allowed is None:
        raise AuditPayloadError(f"Type d'entité non journalisable : {entity_type!r}.")
    for key, value in details.items():
        if any(word in key.lower() for word in FORBIDDEN_KEYS):
            raise AuditPayloadError(f"Clé interdite dans le journal : {key!r}.")
        if key not in allowed:
            raise AuditPayloadError(f"Clé non autorisée pour {entity_type} : {key!r}.")
        if _is_structured(value):
            raise AuditPayloadError(f"Valeur structurée refusée pour {key!r} (pas de diff brut).")


def record(*, actor, action, entity_type, entity_id, details=None):
    """Appends one line to the audit log; 'actor' is None for the system."""
    if action not in AuditLog.Action.values:
        raise AuditPayloadError(f"Action inconnue : {action!r}.")
    details = details or {}
    _check_details(entity_type, details)
    return AuditLog.objects.create(
        actor=actor,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details,
    )
