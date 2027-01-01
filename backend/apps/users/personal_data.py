"""Everything the application keeps about one person, as a ZIP of CSV files.

This answers a right of access request (GDPR, article 15; see docs/RGPD.md).
Each sheet names its columns one by one: a field added to a model later stays
out until someone decides that it belongs here.
"""

import csv
import io
import zipfile
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import date, datetime, time
from pathlib import PurePath
from zoneinfo import ZoneInfo

from django.utils import timezone

from apps.audit.services import record
from apps.users.models import UserPreferences

PARIS = ZoneInfo("Europe/Paris")
DECISION_COMMENT = "Commentaire de la décision"

# Columns that hold a code of the application: the file says it in French.
CODED = frozenset(
    {"role", "pole", "status", "type", "category", "work_mode", "remote_status"}
    | {"source", "clock_out_source", "theme", "density", "language", "time_format"}
)
LABELS = {
    "admin": "Administrateur",
    "manager": "Manager",
    "employee": "Employé",
    "it": "IT",
    "finance": "Finance",
    "hr": "RH",
    "operations": "Opérations",
    "customer_service": "Service client",
    "active": "Valide",
    "incomplete": "Départ non pointé",
    "superseded": "Remplacé par une correction",
    "pending": "En attente",
    "approved": "Acceptée",
    "rejected": "Refusée",
    "office": "Bureau",
    "remote": "Télétravail",
    "manual": "Application",
    "qr": "QR code",
    "badge": "Badge",
    "work": "Travail",
    "training": "Formation",
    "leave": "Congé",
    "sick": "Maladie",
    "paid_leave": "Congés payés",
    "rtt": "RTT",
    "family": "Congé familial",
    "unpaid": "Congé sans solde",
    "other": "Autre",
    "bug": "Bug",
    "idea": "Idée",
    "new": "Nouveau",
    "read": "Lu",
    "done": "Traité",
    "light": "Clair",
    "dark": "Sombre",
    "system": "Système",
    "comfortable": "Confortable",
    "compact": "Compact",
    "fr": "Français",
    "en": "Anglais",
    "h24": "24 h",
    "h12": "12 h",
}


@dataclass(frozen=True)
class Sheet:
    """One CSV file: what it holds, its rows, and the field behind each column."""

    name: str
    about: str
    rows: Callable[..., Iterable]
    columns: dict[str, str]


SHEETS = (
    Sheet(
        "profil.csv",
        "Votre compte.",
        lambda user: [user],
        {
            "Prénom": "first_name",
            "Nom": "last_name",
            "Adresse e-mail": "email",
            "Téléphone": "phone",
            "Rôle": "role",
            "Département": "pole",
            "Compte actif": "is_active",
            "Compte créé le": "date_joined",
            "Désactivé le": "deactivated_at",
            "Identifiant Microsoft": "microsoft_id",
        },
    ),
    Sheet(
        "preferences.csv",
        "Vos réglages d'affichage et de rappel.",
        lambda user: UserPreferences.objects.filter(user=user),
        {
            "Thème": "theme",
            "Densité": "density",
            "Langue": "language",
            "Format de l'heure": "time_format",
            "Taille du texte (%)": "font_scale",
            "Contraste élevé": "high_contrast",
            "Animations réduites": "reduce_motion",
            "Rappels activés": "reminders_enabled",
            "Premier rappel d'arrivée (min)": "first_clock_in_reminder_min",
            "Second rappel d'arrivée (min)": "second_clock_in_reminder_min",
            "Rappel de départ (min)": "clock_out_reminder_min",
            "Par e-mail": "channel_email",
            "Dans l'application": "channel_in_app",
            "Par notification push": "channel_push",
        },
    ),
    Sheet(
        "contrats.csv",
        "Vos contrats et leur durée hebdomadaire.",
        lambda user: user.contracts.order_by("start_date"),
        {"Début": "start_date", "Fin": "end_date", "Heures par semaine": "weekly_hours"},
    ),
    Sheet(
        "equipes.csv",
        "Les équipes dont vous êtes ou avez été membre.",
        lambda user: user.team_memberships.select_related("team").order_by("joined_at"),
        {"Équipe": "team.name", "Arrivée": "joined_at", "Départ": "left_at"},
    ),
    Sheet(
        "equipes-dirigees.csv",
        "Les équipes que vous dirigez.",
        lambda user: user.managed_teams.order_by("name"),
        {"Équipe": "name"},
    ),
    Sheet(
        "pointages.csv",
        "Vos arrivées et vos départs, y compris ceux qu'une correction a remplacés.",
        lambda user: user.clocks.select_related("kiosk", "clock_out_kiosk").order_by("clock_in"),
        {
            "Arrivée": "clock_in",
            "Départ": "clock_out",
            "Mode de travail": "work_mode",
            "Statut": "status",
            "Arrivée pointée avec": "source",
            "Borne d'arrivée": "kiosk.name",
            "Départ pointé avec": "clock_out_source",
            "Borne de départ": "clock_out_kiosk.name",
            "Justification": "justification",
            "Adresse IP": "client_ip",
        },
    ),
    Sheet(
        "corrections.csv",
        "Vos demandes de correction de pointage.",
        lambda user: user.correction_requests.order_by("created_at"),
        {
            "Demandée le": "created_at",
            "Arrivée demandée": "proposed_clock_in",
            "Départ demandé": "proposed_clock_out",
            "Motif": "reason",
            "Statut": "status",
            "Décidée le": "decided_at",
            DECISION_COMMENT: "decision_comment",
        },
    ),
    Sheet(
        "planning.csv",
        "Vos créneaux prévus et vos jours de télétravail.",
        lambda user: user.schedules.order_by("date", "planned_start"),
        {
            "Jour": "date",
            "Début": "planned_start",
            "Fin": "planned_end",
            "Type": "type",
            "Mode de travail": "work_mode",
            "Demande de télétravail": "remote_status",
            "Télétravail demandé le": "remote_requested_at",
        },
    ),
    Sheet(
        "semaine-type.csv",
        "Vos horaires habituels (1 = lundi, 7 = dimanche).",
        lambda user: user.schedule_templates.order_by("valid_from", "weekday", "start_time"),
        {
            "Jour de la semaine": "weekday",
            "Début": "start_time",
            "Fin": "end_time",
            "Valable du": "valid_from",
            "Valable au": "valid_to",
        },
    ),
    Sheet(
        "absences.csv",
        "Vos absences enregistrées, avec leur motif.",
        lambda user: user.absences.order_by("start_date"),
        {"Motif": "type", "Début": "start_date", "Fin": "end_date", "Saisie le": "created_at"},
    ),
    Sheet(
        "demandes-de-conge.csv",
        "Vos demandes de congé et la réponse reçue.",
        lambda user: user.leave_requests.order_by("created_at"),
        {
            "Demandé le": "created_at",
            "Motif": "type",
            "Début": "start_date",
            "Fin": "end_date",
            "Statut": "status",
            "Décidé le": "decided_at",
            DECISION_COMMENT: "decision_comment",
        },
    ),
    Sheet(
        "notifications.csv",
        "Les notifications reçues. Leur texte n'y est pas : il peut nommer des collègues.",
        lambda user: user.notifications.order_by("created_at"),
        {"Reçue le": "created_at", "Titre": "title", "Lue le": "read_at"},
    ),
    Sheet(
        "appareils.csv",
        "Les appareils connectés à votre compte.",
        lambda user: user.sessions.order_by("created_at"),
        {
            "Appareil": "device",
            "Connecté le": "created_at",
            "Vu pour la dernière fois le": "last_seen_at",
            "Déconnecté le": "revoked_at",
        },
    ),
    Sheet(
        "appareils-notifications.csv",
        "Les navigateurs qui reçoivent vos notifications push.",
        lambda user: user.push_subscriptions.order_by("created_at"),
        {
            "Navigateur": "user_agent",
            "Abonné le": "created_at",
            "Dernière utilisation": "last_used_at",
        },
    ),
    Sheet(
        "avis.csv",
        "Les avis que vous avez envoyés sur l'application.",
        lambda user: user.feedback.order_by("created_at"),
        {
            "Envoyé le": "created_at",
            "Catégorie": "category",
            "Message": "message",
            "Page": "page",
            "Statut": "status",
        },
    ),
)

README = """Vos données dans Time Manager
Export du {day}

Ce dossier contient les données que l'application garde sur vous.
Les fichiers .csv s'ouvrent avec Excel ou LibreOffice. Les heures sont celles
de Paris. Un fichier qui n'a que sa ligne de titres veut dire : aucune donnée.

{files}
Ce qui n'y est pas :
- votre mot de passe et les clés de la double authentification : ils sont
  chiffrés ou illisibles, et les copier mettrait votre compte en danger ;
- les données de vos collègues, comme le nom de la personne qui a répondu à
  une demande ;
- le journal d'audit, qui concerne aussi d'autres personnes.

Une erreur, une question ou une demande d'effacement ? Écrivez à un
administrateur.
"""

# A cell that starts so would run as a formula in a spreadsheet.
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def _value(row, path: str):
    """Follows "team.name"; None as soon as a link is empty."""
    value = row
    for name in path.split("."):
        value = getattr(value, name, None)
    return value


def _cell(value) -> str:
    """One value, as a French reader expects it."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Oui" if value else "Non"
    if isinstance(value, datetime):
        return f"{value.astimezone(PARIS):%d/%m/%Y %H:%M}"
    if isinstance(value, date):
        return f"{value:%d/%m/%Y}"
    if isinstance(value, time):
        return f"{value:%H:%M}"
    text = str(value)
    return f"'{text}" if text.startswith(FORMULA_STARTS) else text


def _line(row, paths) -> list[str]:
    values = ((path, _value(row, path)) for path in paths)
    return [_cell(LABELS.get(value, value) if path in CODED else value) for path, value in values]


def _to_csv(sheet: Sheet, user) -> bytes:
    """Semicolons and a BOM, so that Excel reads the columns and the accents."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";")
    writer.writerow(sheet.columns)
    writer.writerows(_line(row, sheet.columns.values()) for row in sheet.rows(user))
    return buffer.getvalue().encode("utf-8-sig")


def _images(user):
    """(name in the archive, content) of the pictures the person imported."""
    preferences = UserPreferences.objects.filter(user=user).first()
    pictures = {
        "photo": user.avatar,
        "fond-d-ecran": preferences.wallpaper_image if preferences else None,
    }
    for name, picture in pictures.items():
        if picture and picture.storage.exists(picture.name):
            with picture.open("rb") as content:
                yield f"images/{name}{PurePath(picture.name).suffix}", content.read()


def export(*, user, actor) -> bytes:
    """The ZIP file; who asked for it goes to the audit log, not what it holds."""
    today = timezone.now().astimezone(PARIS)
    files = "".join(f"{sheet.name}\n  {sheet.about}\n" for sheet in SHEETS)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("LISEZ-MOI.txt", README.format(day=f"{today:%d/%m/%Y}", files=files))
        for sheet in SHEETS:
            archive.writestr(sheet.name, _to_csv(sheet, user))
        for name, content in _images(user):
            archive.writestr(name, content)
    record(
        actor=actor,
        action="data_exported",
        entity_type="User",
        entity_id=user.pk,
        details={"format": "zip"},
    )
    return buffer.getvalue()
