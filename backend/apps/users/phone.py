"""One way to write a phone number, whoever types it."""

import re

from rest_framework.exceptions import ValidationError

SEPARATORS = re.compile(r"[\s.()-]")
FRENCH = r"(?:0|\+33)[1-9][0-9]{8}"
# E.164: a country code, 15 digits at most in all.
ABROAD = r"\+(?!33)[1-9][0-9]{7,14}"


def clean_phone(value: str) -> str:
    """The number without spaces nor dots, or an error. Empty is allowed."""
    number = SEPARATORS.sub("", value)
    if number and not re.fullmatch(f"{FRENCH}|{ABROAD}", number):
        raise ValidationError("Numéro invalide. Exemples : 06 12 34 56 78 ou +33 6 12 34 56 78.")
    return number
