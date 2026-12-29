"""Names never leave: what mask() hides and what reveal() puts back."""

import pytest

from apps.assistant.pseudonyms import Pseudonyms
from apps.users.models import User


def person(first, last, email=None):
    return User(first_name=first, last_name=last, email=email or f"{first}.{last}@pb.fr".lower())


@pytest.fixture
def team():
    return Pseudonyms(
        [
            person("Léa", "Martin", "lea.martin@pb.fr"),
            person("Jean-Pierre", "Le Goff"),
            person("Léa", "Rose"),
            person("Bo", "Li"),
            person("", "", "anonyme@pb.fr"),
        ]
    )


@pytest.mark.parametrize(
    ("written", "sent"),
    [
        ("Les heures de Léa Martin ?", "Les heures de COLLAB_1 ?"),
        ("lea  martin est en retard", "COLLAB_1 est en retard"),
        ("MARTIN Léa", "COLLAB_1"),
        ("Écris à lea.martin@pb.fr", "Écris à COLLAB_1"),
        ("Et Martin, et Jean-Pierre ?", "Et COLLAB_1, et COLLAB_2 ?"),
        ("Pierre et Jean-Pierre", "Pierre et COLLAB_2"),
        # Two people are called Léa: the assistant can ask which one.
        ("Et Léa ?", "Et COLLAB_1 ou COLLAB_3 ?"),
        # Without its capital letter, the word is not a name.
        ("une rose, puis Rose", "une rose, puis COLLAB_3"),
        # Too short to be a name alone.
        ("Li ou Bo Li", "Li ou COLLAB_4"),
    ],
)
def test_mask(team, written, sent):
    assert team.mask(written) == sent


def test_a_decomposed_accent_is_still_a_name(team):
    assert team.mask("Le\u0301a Martin") == "COLLAB_1"


def test_reveal_puts_the_names_back(team):
    answer = "COLLAB_1 et COLLAB_2 ; COLLAB_5 ; COLLAB_12."
    assert (
        team.reveal(answer) == "Léa Martin et Jean-Pierre Le Goff ; Compte anonymisé ; COLLAB_12."
    )


def test_find(team):
    assert team.find(" COLLAB_2 ").last_name == "Le Goff"
    assert team.find("COLLAB_0") is None
    assert team.find("COLLAB_6") is None
    assert team.find("Léa") is None


def test_a_team_without_members_hides_nothing():
    assert Pseudonyms([]).mask("Léa Martin") == "Léa Martin"
