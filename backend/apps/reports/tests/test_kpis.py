"""Calculs des KPI sur des jeux de données figés (TM-38).

Semaine de référence : lundi 2 au vendredi 6 novembre 2026.
Contrat 35 h (7 h par jour), planning 9:00 - 16:00 chaque jour (7 h).

    Jour      Arrivée  Départ   Remarque
    lundi     9:05     16:00    à l'heure, complet
    mardi     9:20     16:00    20 min de retard, complet
    mercredi  8:45     16:00    15 min d'avance, complet
    jeudi     9:00     -        à l'heure, pointage incomplet
    vendredi  -        -        planifié mais pas pointé
"""

import datetime

import pytest
from django.utils import timezone

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports import kpis
from apps.schedules.models import Schedule
from apps.users.models import WorkContract
from apps.users.tests.factories import ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

MONDAY = datetime.date(2026, 11, 2)
FRIDAY = MONDAY + datetime.timedelta(days=4)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


def at(day, hour, minute=0):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=LOCAL_TZ)


def plan(user, day, kind=Schedule.Type.WORK):
    Schedule.objects.create(
        user=user,
        created_by=ManagerFactory(),
        date=day,
        planned_start=datetime.time(9, 0),
        planned_end=datetime.time(16, 0),
        type=kind,
    )


def clock(user, day, arrival, departure=None, **extra):
    return Clock.objects.create(
        user=user,
        clock_in=at(day, *arrival),
        clock_out=at(day, *departure) if departure else None,
        work_mode="office",
        **extra,
    )


@pytest.fixture
def week():
    user = UserFactory()
    WorkContract.objects.create(user=user, start_date=MONDAY, weekly_hours=35)
    for offset in range(5):
        plan(user, MONDAY + datetime.timedelta(days=offset))
    day = MONDAY
    clock(user, day, (9, 5), (16, 0))
    clock(user, day + datetime.timedelta(days=1), (9, 20), (16, 0))
    clock(user, day + datetime.timedelta(days=2), (8, 45), (16, 0))
    clock(user, day + datetime.timedelta(days=3), (9, 0), status=Clock.Status.INCOMPLETE)
    return user


def test_punctuality_rate(week):
    # Jours planifiés ET pointés : lun, mar, mer, jeu = 4 (vendredi ignoré).
    # À ± 10 min : lundi (+5) et jeudi (0). Mardi +20 et mercredi -15 sont hors fenêtre.
    # 2 / 4 = 50 %.
    assert kpis.punctuality_rate(week, MONDAY, FRIDAY) == 50.0


def test_completeness_rate(week):
    # Jours pointés : lun, mar, mer, jeu = 4. Jeudi n'a pas de sortie.
    # 3 / 4 = 75 %.
    assert kpis.completeness_rate(week, MONDAY, FRIDAY) == 75.0


def test_hours_balance(week):
    # Travaillé (pointages complets) : 6 h 55 + 6 h 40 + 7 h 15
    #   = 6,92 + 6,67 + 7,25 = 20,84 h.
    # Dû : 5 jours x 35 h / 5 = 35 h.
    # 20,84 - 35 = -14,16, arrondi à -14,2 h.
    assert kpis.hours_balance(week, MONDAY, FRIDAY) == -14.2


def test_planning_compliance(week):
    # Planifié : 5 x 7 h = 35 h.
    # Dans le créneau 9:00 - 16:00 : lundi 6 h 55, mardi 6 h 40,
    # mercredi 7 h (les 15 min avant 9:00 ne comptent pas), jeudi 0 (incomplet).
    # 20 h 35 = 20,583 h ; 20,583 / 35 = 58,81 %, arrondi à 58,8 %.
    assert kpis.planning_compliance(week, MONDAY, FRIDAY) == 58.8


def test_leave_and_weekend_are_not_due():
    # Lundi travaillé 9:00 - 16:00 = 7 h. Mardi en congé : rien n'est dû.
    # Du lundi au mardi : dû = 7 h (lundi seulement), balance = 7 - 7 = 0 h.
    user = UserFactory()
    WorkContract.objects.create(user=user, start_date=MONDAY, weekly_hours=35)
    clock(user, MONDAY, (9, 0), (16, 0))
    plan(user, MONDAY + datetime.timedelta(days=1), kind=Schedule.Type.LEAVE)
    assert kpis.hours_balance(user, MONDAY, MONDAY + datetime.timedelta(days=1)) == 0.0
    # Samedi et dimanche : rien n'est dû, rien n'est travaillé, balance = 0 h.
    saturday = MONDAY + datetime.timedelta(days=5)
    assert kpis.hours_balance(user, saturday, saturday + datetime.timedelta(days=1)) == 0.0


def test_today_is_not_judged_on_completeness():
    # Un pointage ouvert aujourd'hui n'est pas un oubli : aucun jour jugé.
    user = UserFactory()
    Clock.objects.create(user=user, clock_in=timezone.now(), work_mode="office")
    today = timezone.now().astimezone(LOCAL_TZ).date()
    assert kpis.completeness_rate(user, today, today) is None


def test_no_data_gives_none():
    user = UserFactory()
    for kpi in kpis.KPI_REGISTRY.values():
        assert kpi["fn"](user, MONDAY, FRIDAY) is None


@pytest.mark.parametrize(
    ("current", "previous", "expected"),
    [(80.0, 70.0, "up"), (70.0, 80.0, "down"), (80.0, 79.8, "flat"), (80.0, None, "flat")],
)
def test_trend(current, previous, expected):
    assert kpis._trend(current, previous) == expected


def test_team_value_is_the_mean_of_members_with_data(week):
    # week : 50 % de ponctualité ; l'autre membre n'a aucune donnée et ne compte pas.
    report = kpis.global_report([week, UserFactory()], MONDAY, FRIDAY)
    punctuality = next(kpi for kpi in report if kpi["key"] == "punctuality")
    assert punctuality["value"] == 50.0
    # Semaine précédente vide : pas de comparaison possible.
    assert punctuality["trend"] == "flat"
