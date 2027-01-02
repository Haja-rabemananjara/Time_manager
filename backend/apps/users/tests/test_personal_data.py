"""Right of access: what the export holds, what it leaves out, who may ask."""

import csv
import io
import zipfile
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.core.files.base import ContentFile
from rest_framework.test import APIClient

from apps.absences.models import Absence, LeaveRequest
from apps.audit.models import AuditLog
from apps.authentication.models import Session
from apps.clocks.models import Clock
from apps.corrections.models import CorrectionRequest
from apps.feedback.models import Feedback
from apps.notifications.models import Notification, PushSubscription
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users import personal_data
from apps.users.models import UserPreferences, WorkContract
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

ME = "/api/v1/users/me/personal-data/"
START = datetime(2026, 12, 15, 8, 2, tzinfo=ZoneInfo("Europe/Paris"))


@pytest.fixture
def lea(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    return UserFactory(first_name="Léa", last_name="Martin", phone="+33601020304", pole="hr")


def ask(caller, url=ME):
    client = APIClient()
    client.force_authenticate(caller)
    return client.get(url)


def url_of(user):
    return f"/api/v1/users/{user.pk}/personal-data/"


def archive(user):
    return zipfile.ZipFile(io.BytesIO(personal_data.export(user=user, actor=user)))


def rows(user, name):
    text = archive(user).read(name).decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text), delimiter=";"))


def test_a_person_downloads_their_own_data(lea):
    response = ask(lea)
    assert response.status_code == 200
    assert response["Content-Type"] == "application/zip"
    assert "attachment" in response["Content-Disposition"]
    assert response["Cache-Control"] == "private, no-store"

    names = zipfile.ZipFile(io.BytesIO(response.content)).namelist()
    assert names == ["LISEZ-MOI.txt", *(sheet.name for sheet in personal_data.SHEETS)]


def test_an_admin_answers_for_someone_who_left(lea):
    lea.is_active = False
    lea.save()
    admin = AdminFactory()

    assert ask(admin, url_of(lea)).status_code == 200

    line = AuditLog.objects.get(action=AuditLog.Action.DATA_EXPORTED)
    assert (line.actor, line.entity_type, line.entity_id) == (admin, "User", lea.pk)
    assert line.details == {"format": "zip"}


def test_a_manager_never_gets_the_data_of_their_team(lea):
    manager = ManagerFactory()
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=lea, joined_at=date(2026, 1, 1))

    assert ask(manager, url_of(lea)).status_code == 403
    assert not AuditLog.objects.filter(action=AuditLog.Action.DATA_EXPORTED).exists()


def test_the_profile_is_written_for_a_french_reader(lea):
    [profile] = rows(lea, "profil.csv")
    assert profile["Prénom"] == "Léa"
    assert profile["Rôle"] == "Employé"
    assert profile["Département"] == "RH"
    assert profile["Compte actif"] == "Oui"
    assert profile["Désactivé le"] == ""


def test_clocks_and_corrections_keep_their_history(lea):
    clock = Clock.objects.create(
        user=lea, clock_in=START, work_mode="remote", status="incomplete", client_ip="10.0.0.1"
    )
    CorrectionRequest.objects.create(
        requester=lea,
        original_clock=clock,
        proposed_clock_in=START,
        proposed_clock_out=START + timedelta(hours=8),
        reason="Oubli en partant",
    )

    [line] = rows(lea, "pointages.csv")
    assert line["Arrivée"] == "15/12/2026 08:02"
    assert line["Départ"] == ""
    assert line["Mode de travail"] == "Télétravail"
    assert line["Statut"] == "Départ non pointé"
    assert line["Borne d'arrivée"] == ""
    assert line["Adresse IP"] == "10.0.0.1"
    [request] = rows(lea, "corrections.csv")
    assert request["Départ demandé"] == "15/12/2026 16:02"
    assert (request["Motif"], request["Statut"]) == ("Oubli en partant", "En attente")


def test_work_and_absences_are_complete(lea):
    day = date(2026, 12, 15)
    manager = ManagerFactory()
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=lea, joined_at=day)
    WorkContract.objects.create(user=lea, start_date=day, weekly_hours=35)
    Schedule.objects.create(
        user=lea, created_by=manager, date=day, planned_start=time(9), planned_end=time(17)
    )
    Absence.objects.create(user=lea, created_by=manager, type="sick", start_date=day, end_date=day)
    LeaveRequest.objects.create(requester=lea, type="rtt", start_date=day, end_date=day)

    assert rows(lea, "equipes.csv")[0]["Équipe"] == "Support"
    assert rows(manager, "equipes-dirigees.csv") == [{"Équipe": "Support"}]
    assert rows(lea, "contrats.csv")[0]["Début"] == "15/12/2026"
    assert rows(lea, "planning.csv")[0]["Début"] == "09:00"
    # The person may read their own reason, unlike their manager.
    assert rows(lea, "absences.csv")[0]["Motif"] == "Maladie"
    assert rows(lea, "demandes-de-conge.csv")[0]["Motif"] == "RTT"


def test_nothing_about_someone_else_is_included(lea):
    other = UserFactory(first_name="Omar", last_name="Haddad")
    Clock.objects.create(user=other, clock_in=START, work_mode="office")
    Notification.objects.create(
        user=lea,
        type=Notification.Type.CLOCK_NEEDS_REVIEW,
        title="Pointage à régulariser",
        body="Omar Haddad n'a pas pointé son départ.",
        dedup_key="k1",
    )

    assert rows(lea, "pointages.csv") == []
    [received] = rows(lea, "notifications.csv")
    assert received["Titre"] == "Pointage à régulariser"
    files = archive(lea)
    assert not any("Haddad" in files.read(name).decode() for name in files.namelist())


def test_no_secret_leaves_the_application(lea):
    lea.set_password("Un-secret-solide-42")
    lea.save()
    Session.objects.create(user=lea, device="Chrome sur Windows")
    PushSubscription.objects.create(
        user=lea, endpoint="https://push.test/1", p256dh_key="cle-p256", auth_key="cle-auth"
    )

    files = archive(lea)
    content = "".join(files.read(name).decode() for name in files.namelist())
    assert "Chrome sur Windows" in content
    for secret in (lea.password, "https://push.test/1", "cle-p256", "cle-auth"):
        assert secret not in content


def test_a_free_text_cannot_run_as_a_formula(lea):
    Feedback.objects.create(author=lea, category="idea", message="=1+1")
    assert rows(lea, "avis.csv")[0]["Message"] == "'=1+1"
    assert rows(lea, "profil.csv")[0]["Téléphone"] == "'+33601020304"


def test_the_imported_pictures_are_included(lea):
    lea.avatar.save("moi.png", ContentFile(b"photo"))
    preferences = UserPreferences.objects.create(user=lea)
    preferences.wallpaper_image.save("fond.webp", ContentFile(b"fond"))

    files = archive(lea)
    assert files.read("images/photo.png") == b"photo"
    assert files.read("images/fond-d-ecran.webp") == b"fond"


def test_a_picture_lost_on_disk_does_not_block_the_answer(lea):
    lea.avatar = "avatars/perdue.png"
    lea.save()
    assert "images/photo.png" not in archive(lea).namelist()


def test_the_readme_explains_every_file(lea):
    readme = archive(lea).read("LISEZ-MOI.txt").decode()
    assert all(sheet.name in readme for sheet in personal_data.SHEETS)
