"""Names stay here: the AI provider only reads codes such as COLLAB_3.

Every text that leaves goes through mask(), every answer that comes back goes
through reveal(). Codes follow the order in which people joined the team, so a
code means the same person from one question to the next.
"""

import re
import unicodedata

from apps.users.models import User

CODE = re.compile(r"COLLAB_(\d+)")
# A shorter first name or last name alone is too likely to be another word.
MIN_LENGTH = 3


def _fold(text):
    """Lower case without accents, one character for one character."""
    return "".join(unicodedata.normalize("NFD", char)[0].lower()[0] for char in text)


class Pseudonyms:
    def __init__(self, people):
        self.people = list(people)
        self._codes = {user.pk: f"COLLAB_{n}" for n, user in enumerate(self.people, start=1)}
        self._whole: dict[str, list[str]] = {}
        self._alone: dict[str, list[str]] = {}
        for user in self.people:
            first, last = user.first_name.strip(), user.last_name.strip()
            for text in (user.email, f"{first} {last}", f"{last} {first}"):
                self._index(self._whole, text, user)
            for text in (first, last):
                if len(text) >= MIN_LENGTH:
                    self._index(self._alone, text, user)
        known = sorted({*self._whole, *self._alone}, key=len, reverse=True)
        words = "|".join(re.escape(name).replace(r"\ ", r"\s+") for name in known)
        self._names = re.compile(rf"(?<![\w-])(?:{words})(?![\w-])") if known else None

    def _index(self, table, text, user):
        key = " ".join(_fold(text).split())
        code = self._codes[user.pk]
        if key and code not in table.setdefault(key, []):
            table[key].append(code)

    @classmethod
    def for_team(cls, team):
        """Everyone who was ever in the team: a question may be about a past month."""
        rows = team.memberships.order_by("joined_at", "pk").values_list("user_id", flat=True)
        order = list(dict.fromkeys(rows))
        return cls(sorted(User.objects.filter(pk__in=order), key=lambda u: order.index(u.pk)))

    def code(self, user):
        return self._codes[user.pk]

    def find(self, code):
        """The person behind a code, or None."""
        match = CODE.fullmatch(code.strip())
        number = int(match.group(1)) if match else 0
        return self.people[number - 1] if 0 < number <= len(self.people) else None

    def mask(self, text):
        """Replaces the names of the team by their codes.

        A first name or a last name alone needs its capital letter: "Rose" is a
        person, "rose" a colour. A name shared by several people gives all
        their codes, so the assistant can ask which one is meant.
        """
        text = unicodedata.normalize("NFC", text)
        if self._names is None:
            return text

        def code_of(match):
            written = text[match.start() : match.end()]
            name = " ".join(match.group().split())
            codes = self._whole.get(name)
            if codes is None:
                if not written[0].isupper():
                    return written
                codes = self._alone[name]
            return " ou ".join(codes)

        parts, position = [], 0
        for match in self._names.finditer(_fold(text)):
            parts += [text[position : match.start()], code_of(match)]
            position = match.end()
        return "".join([*parts, text[position:]])

    def reveal(self, text):
        """Puts the names back in an answer; a code nobody has is left as it is."""

        def name_of(match):
            user = self.find(match.group())
            if user is None:
                return match.group()
            return f"{user.first_name} {user.last_name}".strip() or "Compte anonymisé"

        return CODE.sub(name_of, text)
