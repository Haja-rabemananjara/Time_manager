"""No notification or e-mail blames or pressures people (UI_GUIDELINES, section 9).

A list of phrases never replaces a review: it only keeps the known ones out.
"""

import re
from pathlib import Path

import pytest

from apps.notifications.catalog import MESSAGES

EMAILS = Path(__file__).parent.parent / "templates" / "emails"

FORBIDDEN = [
    r"vous n'avez (rien fait|pas encore|toujours pas)",
    r"vous (auriez dû|devriez)",
    r"(encore|déjà) (oublié|en retard)",
    r"dommage|tant pis|quel gâchis",
    r"dernière chance|dépêchez-vous|plus que \d+",
]

TEXTS = {
    **{str(type): f"{text['title']} {text['body']}" for type, text in MESSAGES.items()},
    **{path.name: path.read_text(encoding="utf-8") for path in EMAILS.iterdir()},
}


@pytest.mark.parametrize("source", TEXTS)
def test_no_text_blames_or_pressures(source):
    text = " ".join(TEXTS[source].split()).replace("\u2019", "'")
    assert [phrase for phrase in FORBIDDEN if re.search(phrase, text, re.IGNORECASE)] == []


def test_the_welcome_email_promises_only_what_exists():
    """No screen lets a new person choose a password: the texts must not say so."""
    for source in (TEXTS["account_created"], TEXTS["account_created.html"]):
        text = " ".join(source.split())
        assert "compte Microsoft" in text
        assert "mot de passe qui vous a été communiqué" in text
