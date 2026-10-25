"""Jeu de données de démonstration et de test de charge.

Crée des comptes fictifs (tous dans le domaine DEMO_DOMAIN), leurs équipes,
contrats, préférences, semaines types, créneaux, absences et pointages.
Les données sont déterministes : deux exécutions produisent le même résultat.
Les comptes sont créés directement en base, sans passer par create_user :
on ne veut ni 600 e-mails d'invitation, ni 600 lignes d'audit.
"""

import random
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.contrib.auth.hashers import make_password
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.absences.models import Absence
from apps.audit.models import AuditLog
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.corrections.models import CorrectionRequest
from apps.schedules.models import Schedule, ScheduleTemplate, WorkMode
from apps.teams.models import Team, TeamMembership
from apps.users.models import User, UserPreferences, WorkContract

DEMO_DOMAIN = "demo.primebank.test"
DEMO_PASSWORD = "Demo-PrimeBank-2026"
TEAM_SIZE = 20
BATCH = 2000

FIRST_NAMES = [
    "Camille",
    "Léa",
    "Hugo",
    "Lucas",
    "Chloé",
    "Emma",
    "Nathan",
    "Inès",
    "Louis",
    "Manon",
    "Jules",
    "Sarah",
    "Adam",
    "Lina",
    "Gabriel",
    "Zoé",
    "Raphaël",
    "Jade",
    "Arthur",
    "Yasmine",
]
LAST_NAMES = [
    "Martin",
    "Bernard",
    "Dubois",
    "Thomas",
    "Robert",
    "Richard",
    "Petit",
    "Durand",
    "Leroy",
    "Moreau",
    "Simon",
    "Laurent",
    "Lefebvre",
    "Michel",
    "Garcia",
    "David",
    "Bertrand",
    "Roux",
    "Vincent",
    "Fournier",
    "Morel",
    "Girard",
    "Andre",
    "Mercier",
    "Diallo",
    "Nguyen",
]
POLES = list(User.Pole.values)
# Créneaux d'une journée type : matin et après-midi, 7 h au total.
SLOTS = [(time(9, 0), time(12, 30)), (time(13, 30), time(17, 0))]


class DemoDataExists(Exception):
    pass


def demo_users():
    return User.objects.filter(email__endswith=f"@{DEMO_DOMAIN}")


@transaction.atomic
def reset():
    """Supprime toutes les données rattachées aux comptes de démo."""
    users = demo_users()
    CorrectionRequest.objects.filter(Q(requester__in=users) | Q(reviewer__in=users)).delete()
    Clock.objects.filter(user__in=users).delete()
    Absence.objects.filter(Q(user__in=users) | Q(created_by__in=users)).delete()
    Schedule.objects.filter(Q(user__in=users) | Q(created_by__in=users)).delete()
    ScheduleTemplate.objects.filter(Q(user__in=users) | Q(created_by__in=users)).delete()
    WorkContract.objects.filter(user__in=users).delete()
    TeamMembership.objects.filter(Q(user__in=users) | Q(team__manager__in=users)).delete()
    Team.objects.filter(manager__in=users).delete()
    AuditLog.objects.filter(actor__in=users).delete()
    count, _ = users.delete()
    return count


def _weekdays(start, end):
    day = start
    while day <= end:
        if day.weekday() < 5:
            yield day
        day += timedelta(days=1)


def _at(day, moment, minutes=0):
    return datetime.combine(day, moment, tzinfo=LOCAL_TZ) + timedelta(minutes=minutes)


def _make_users(size, password):
    users = [
        User(
            email=f"admin@{DEMO_DOMAIN}",
            first_name="Alex",
            last_name="Admin",
            role=User.Role.ADMIN,
            password=password,
        )
    ]
    for n in range(1, size):
        team_index = (n - 1) // TEAM_SIZE
        users.append(
            User(
                email=f"user{n:03d}@{DEMO_DOMAIN}",
                first_name=FIRST_NAMES[n % len(FIRST_NAMES)],
                last_name=LAST_NAMES[(n * 7) % len(LAST_NAMES)],
                role=User.Role.MANAGER if (n - 1) % TEAM_SIZE == 0 else User.Role.EMPLOYEE,
                pole=POLES[team_index % len(POLES)],
                password=password,
            )
        )
    return User.objects.bulk_create(users, batch_size=BATCH)


def _make_teams(workers, hired_on):
    teams, memberships = [], []
    for start in range(0, len(workers), TEAM_SIZE):
        members = workers[start : start + TEAM_SIZE]
        team = Team(
            name=f"Démo · équipe {start // TEAM_SIZE + 1:02d}",
            description=f"Pôle {members[0].get_pole_display()}",
            manager=members[0],
        )
        teams.append(team)
        memberships += [TeamMembership(team=team, user=m, joined_at=hired_on) for m in members]
    Team.objects.bulk_create(teams, batch_size=BATCH)
    TeamMembership.objects.bulk_create(memberships, batch_size=BATCH)
    return teams


def _plan_and_clock(workers, admin, history_start, history_end, plan_end):
    """Semaine type, créneaux, absences et pointages, avec quelques écarts réalistes."""
    templates, schedules, absences, clocks = [], [], [], []
    for index, user in enumerate(workers):
        remote_friday = index % 5 < 2
        on_leave = set()
        if index % 25 == 3:
            leave_start = history_start + timedelta(days=7)
            on_leave = {leave_start + timedelta(days=n) for n in range(5)}
            absences.append(
                Absence(
                    user=user,
                    created_by=admin,
                    type=Absence.Type.PAID_LEAVE,
                    start_date=min(on_leave),
                    end_date=max(on_leave),
                )
            )
        for weekday in range(1, 6):
            for start, end in SLOTS:
                templates.append(
                    ScheduleTemplate(
                        user=user,
                        created_by=admin,
                        weekday=weekday,
                        start_time=start,
                        end_time=end,
                        valid_from=history_start,
                    )
                )
        for day in _weekdays(history_start, plan_end):
            mode = WorkMode.REMOTE if remote_friday and day.weekday() == 4 else WorkMode.OFFICE
            day_type = Schedule.Type.LEAVE if day in on_leave else Schedule.Type.WORK
            for start, end in SLOTS:
                schedules.append(
                    Schedule(
                        user=user,
                        created_by=admin,
                        date=day,
                        planned_start=start,
                        planned_end=end,
                        type=day_type,
                        work_mode=mode,
                    )
                )
            if day > history_end or day in on_leave:
                continue
            clocks += _day_of_clocks(user, index, day, mode)
    ScheduleTemplate.objects.bulk_create(templates, batch_size=BATCH)
    Schedule.objects.bulk_create(schedules, batch_size=BATCH)
    Absence.objects.bulk_create(absences, batch_size=BATCH)
    Clock.objects.bulk_create(clocks, batch_size=BATCH)
    return len(templates), len(schedules), len(absences), len(clocks)


def _day_of_clocks(user, index, day, mode):
    rng = random.Random(f"{user.email}:{day.isoformat()}")
    signature = index + day.toordinal()
    late = 20 + rng.randint(0, 25) if signature % 10 == 0 else rng.randint(-8, 6)
    morning = Clock(
        user=user,
        work_mode=mode,
        clock_in=_at(day, SLOTS[0][0], late),
        clock_out=_at(day, SLOTS[0][1], rng.randint(-5, 10)),
    )
    afternoon = Clock(
        user=user,
        work_mode=mode,
        clock_in=_at(day, SLOTS[1][0], rng.randint(-5, 10)),
        clock_out=_at(day, SLOTS[1][1], rng.randint(-10, 30)),
    )
    if signature % 37 == 0:
        # Oubli de sortie : pointage incomplet, compté 0 h.
        afternoon.clock_out = None
        afternoon.status = Clock.Status.INCOMPLETE
        afternoon.needs_review = True
    return [morning, afternoon]


@transaction.atomic
def seed(*, size=600, weeks=4):
    if demo_users().exists():
        raise DemoDataExists
    today = timezone.localdate()
    this_monday = today - timedelta(days=today.weekday())
    history_start = this_monday - timedelta(weeks=weeks)
    hired_on = history_start - timedelta(days=365)

    users = _make_users(size, make_password(DEMO_PASSWORD))
    admin, workers = users[0], users[1:]
    UserPreferences.objects.bulk_create(
        [UserPreferences(user=user) for user in users], batch_size=BATCH
    )
    WorkContract.objects.bulk_create(
        [
            WorkContract(
                user=user,
                start_date=hired_on,
                weekly_hours=Decimal("28") if index % 10 == 9 else Decimal("35"),
            )
            for index, user in enumerate(users)
        ],
        batch_size=BATCH,
    )
    teams = _make_teams(workers, hired_on)
    templates, schedules, absences, clocks = _plan_and_clock(
        workers,
        admin,
        history_start,
        history_end=today - timedelta(days=1),
        plan_end=this_monday + timedelta(days=11),
    )
    return {
        "users": len(users),
        "teams": len(teams),
        "templates": templates,
        "schedules": schedules,
        "absences": absences,
        "clocks": clocks,
    }
