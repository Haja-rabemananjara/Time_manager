"""Dataset for demonstration and load testing.

Creates dummy accounts (all within the DEMO_DOMAIN), along with their teams,
contracts, preferences, standard weekly schedules, time slots, absences, and time logs.
The data is deterministic: two separate executions will produce the same result.
Accounts are created directly in the database, bypassing the `create_user` function—
this avoids generating 600 invitation emails or 600 audit log entries.
"""

import random
from datetime import date, datetime, time, timedelta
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

DEMO_DOMAIN = "demoprimebank.test"
DEMO_PASSWORD = "Demo-PrimeBank-2026"
TEAM_SIZE = 20
ADMIN_COUNT = 2
BATCH = 2000

SHOWCASE = {
    1: "punctual",
    2: "late",
    3: "remote",
    4: "sick",
    5: "part_time",
}

ABSENCE_ROTATION = [
    Absence.Type.PAID_LEAVE,
    Absence.Type.RTT,
    Absence.Type.SICK,
    Absence.Type.FAMILY,
    Absence.Type.UNPAID,
    Absence.Type.OTHER,
]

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
    """Accounts named by role: adminNNN, managerNNN, userNNN."""
    users = [
        User(
            email=f"admin{n:03d}@{DEMO_DOMAIN}",
            first_name=FIRST_NAMES[n % len(FIRST_NAMES)],
            last_name="Admin",
            role=User.Role.ADMIN,
            password=password,
        )
        for n in range(1, ADMIN_COUNT + 1)
    ]
    workers = size - ADMIN_COUNT
    teams_count = max(1, -(-workers // TEAM_SIZE))
    managers, employees = [], []
    for n in range(1, teams_count + 1):
        managers.append(
            User(
                email=f"manager{n:03d}@{DEMO_DOMAIN}",
                first_name=FIRST_NAMES[n % len(FIRST_NAMES)],
                last_name=LAST_NAMES[(n * 7) % len(LAST_NAMES)],
                role=User.Role.MANAGER,
                pole=POLES[(n - 1) % len(POLES)],
                password=password,
            )
        )
    for n in range(1, workers - teams_count + 1):
        employees.append(
            User(
                email=f"user{n:03d}@{DEMO_DOMAIN}",
                first_name=FIRST_NAMES[n % len(FIRST_NAMES)],
                last_name=LAST_NAMES[(n * 7) % len(LAST_NAMES)],
                role=User.Role.EMPLOYEE,
                pole=POLES[((n - 1) // (TEAM_SIZE - 1)) % len(POLES)],
                password=password,
            )
        )
    User.objects.bulk_create(users + managers + employees, batch_size=BATCH)
    return users, managers, employees


def _make_teams(managers, employees, hired_on):
    teams, memberships = [], []
    per_team = TEAM_SIZE - 1
    for index, manager in enumerate(managers):
        members = employees[index * per_team : (index + 1) * per_team]
        team = Team(
            name=f"Démo · équipe {index + 1:02d}",
            description=f"Pôle {manager.get_pole_display()}",
            manager=manager,
        )
        teams.append(team)
        memberships += [TeamMembership(team=team, user=m, joined_at=hired_on) for m in members]
    Team.objects.bulk_create(teams, batch_size=BATCH)
    TeamMembership.objects.bulk_create(memberships, batch_size=BATCH)
    return teams


def _absence_for(index, history_start):
    """One absence across six profiles, by cycling through the six patterns."""
    if index % 25 != 3 and index not in (4, 5):
        return None, set()
    kind = ABSENCE_ROTATION[index % len(ABSENCE_ROTATION)]
    if index == 4:
        kind = Absence.Type.SICK
    if index == 5:
        kind = Absence.Type.PAID_LEAVE
    start = history_start + timedelta(days=7)
    days = {start + timedelta(days=n) for n in range(5)}
    return kind, days


REMOTE_REQUESTERS = {3, 7, 12, 18, 23}


def _remote_status(user_index, day, today, mode):
    """Upcoming remote slots carry a request: either pending or decided."""
    if mode != WorkMode.REMOTE or day <= today:
        return ""
    if user_index in REMOTE_REQUESTERS:
        return Schedule.RemoteStatus.PENDING
    if user_index % 7 == 0:
        return Schedule.RemoteStatus.APPROVED
    if user_index % 11 == 0:
        return Schedule.RemoteStatus.REJECTED
    return Schedule.RemoteStatus.APPROVED


def _plan_and_clock(employees, managers, admin, history_start, history_end, plan_end):
    """Typical week, time slots, absences, and clock-ins/clock-outs, with realistic variations."""
    today = timezone.localdate()
    templates, schedules, absences, clocks = [], [], [], []
    for index, user in enumerate(employees, start=1):
        profile = SHOWCASE.get(index)
        remote_days = {4} if profile == "remote" else ({4} if index % 5 < 2 else set())
        kind, on_leave = _absence_for(index, history_start)
        if kind is not None:
            absences.append(
                Absence(
                    user=user,
                    created_by=admin,
                    type=kind,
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
            mode = WorkMode.REMOTE if day.weekday() in remote_days else WorkMode.OFFICE
            day_type = Schedule.Type.LEAVE if day in on_leave else Schedule.Type.WORK
            status = _remote_status(index, day, today, mode)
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
                        remote_status=status,
                    )
                )
            if day > history_end or day in on_leave:
                continue
            clocks += _day_of_clocks(user, index, day, mode, profile)
    ScheduleTemplate.objects.bulk_create(templates, batch_size=BATCH)
    Schedule.objects.bulk_create(schedules, batch_size=BATCH)
    Absence.objects.bulk_create(absences, batch_size=BATCH)
    Clock.objects.bulk_create(clocks, batch_size=BATCH)
    return len(templates), len(schedules), len(absences), len(clocks)


def _day_of_clocks(user, index, day, mode, profile=None):
    rng = random.Random(f"{user.email}:{day.isoformat()}")
    signature = index + day.toordinal()
    if profile == "punctual":
        late = rng.randint(-3, 3)
    elif profile == "late":
        late = rng.randint(15, 40)
    else:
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
    forgets = profile == "late" and signature % 9 == 0
    if forgets or (profile is None and signature % 37 == 0):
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
    plan_end = date(2026, 12, 31)

    admins, managers, employees = _make_users(size, make_password(DEMO_PASSWORD))
    everyone = admins + managers + employees
    UserPreferences.objects.bulk_create(
        [UserPreferences(user=u) for u in everyone], batch_size=BATCH
    )
    WorkContract.objects.bulk_create(
        [
            WorkContract(
                user=user,
                start_date=hired_on,
                weekly_hours=Decimal("28") if index == 5 or index % 10 == 9 else Decimal("35"),
            )
            for index, user in enumerate(everyone)
        ],
        batch_size=BATCH,
    )
    teams = _make_teams(managers, employees, hired_on)
    templates, schedules, absences, clocks = _plan_and_clock(
        employees,
        managers,
        admins[0],
        history_start,
        history_end=today - timedelta(days=1),
        plan_end=plan_end,
    )
    return {
        "users": len(everyone),
        "teams": len(teams),
        "templates": templates,
        "schedules": schedules,
        "absences": absences,
        "clocks": clocks,
    }
