"""Import CSV des salariés : les lignes valides sont créées, les autres signalées."""

import csv
import io

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers

from apps.teams import services as team_services
from apps.teams.models import Team
from apps.users import contract_services, services
from apps.users.contract_serializers import WorkContractCreateSerializer
from apps.users.serializers import UserCreateSerializer

REQUIRED_COLUMNS = {"email", "first_name", "last_name"}
USER_COLUMNS = ("email", "first_name", "last_name", "phone", "pole")
ALLOWED_COLUMNS = {*USER_COLUMNS, "team", "weekly_hours"}
MAX_BYTES = 1024 * 1024
MAX_ROWS = 3000


class ImportFileError(Exception):
    """Le fichier entier est inutilisable : rien n'est importé."""


def read_rows(upload):
    """Retourne [(numéro de ligne Excel, {colonne: valeur})]."""
    if upload.size > MAX_BYTES:
        raise ImportFileError("Le fichier dépasse 1 Mo.")
    try:
        # utf-8-sig retire le BOM ajouté par Excel.
        text = upload.read().decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ImportFileError("Enregistrez le fichier au format « CSV UTF-8 ».")

    first_line = text.partition("\n")[0]
    delimiter = ";" if ";" in first_line else ","
    try:
        table = list(csv.reader(io.StringIO(text, newline=""), delimiter=delimiter))
    except csv.Error:
        raise ImportFileError("Le fichier n'est pas un CSV lisible.")
    if not table:
        raise ImportFileError("Le fichier est vide.")

    header = [name.strip().lower() for name in table[0]]
    missing = REQUIRED_COLUMNS - set(header)
    unknown = set(header) - ALLOWED_COLUMNS
    if missing:
        raise ImportFileError(f"Colonnes manquantes : {', '.join(sorted(missing))}.")
    if unknown:
        # Une colonne « role » ou « password » est refusée ici.
        raise ImportFileError(f"Colonnes non autorisées : {', '.join(sorted(unknown))}.")
    if len(set(header)) != len(header):
        raise ImportFileError("Une colonne apparaît deux fois.")

    rows = []
    for line, values in enumerate(table[1:], start=2):
        values = [value.strip() for value in values]
        if not any(values):
            continue  # ligne vide, mais la numérotation reste celle d'Excel
        if len(values) > len(header):
            rows.append((line, None))
            continue
        rows.append((line, dict(zip(header, values))))
    if len(rows) > MAX_ROWS:
        raise ImportFileError(f"Le fichier dépasse {MAX_ROWS} lignes.")
    return rows


def _error(line, field, message):
    return {"line": line, "field": field, "message": str(message)}


def _validate(line, row, request):
    """Valide toute la ligne avant d'écrire, pour signaler toutes ses erreurs."""
    errors = []
    data = {name: row[name] for name in USER_COLUMNS if row.get(name)}

    # Mêmes règles que la création manuelle d'un utilisateur.
    user_serializer = UserCreateSerializer(data=data, context={"request": request})
    if not user_serializer.is_valid():
        for field, messages in user_serializer.errors.items():
            first = messages[0]
            if field == "email" and first.code == "unique":
                first = "Un compte existe déjà avec cet email."
            errors.append(_error(line, field, first))
            
    team = None
    if row.get("team"):
        team = Team.objects.filter(name__iexact=row["team"]).first()
        if team is None:
            errors.append(_error(line, "team", "Équipe inconnue."))

    hours = None
    if row.get("weekly_hours"):
        field = WorkContractCreateSerializer().fields["weekly_hours"]
        try:
            hours = field.run_validation(row["weekly_hours"].replace(",", "."))
        except serializers.ValidationError as error:
            errors.append(_error(line, "weekly_hours", error.detail[0]))

    return user_serializer, team, hours, errors


def import_users(*, request, upload):
    created = 0
    errors = []
    seen_emails = set()

    for line, row in read_rows(upload):
        if row is None:
            errors.append(_error(line, None, "Trop de colonnes sur cette ligne."))
            continue

        email = row.get("email", "").lower()
        if email and email in seen_emails:
            errors.append(_error(line, "email", "Email présent plusieurs fois dans le fichier."))
            continue
        seen_emails.add(email)

        user_serializer, team, hours, line_errors = _validate(line, row, request)
        if line_errors:
            errors += line_errors
            continue

        try:
            # Une ligne = une transaction : compte, équipe et contrat, ou rien.
            with transaction.atomic():
                user = services.create_user(
                    actor=request.user, **user_serializer.validated_data
                )
                if team:
                    team_services.add_member(team=team, user=user, actor=request.user)
                if hours:
                    contract_services.start_contract(
                        actor=request.user,
                        user=user,
                        weekly_hours=hours,
                        start_date=timezone.localdate(),
                    )
        except IntegrityError:
            errors.append(_error(line, None, "Conflit en base, ligne non importée."))
            continue
        created += 1

    return {"created": created, "errors": errors}