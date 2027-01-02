"""Dataset for demonstration and load testing.

Creates dummy accounts (all within the DEMO_DOMAIN), along with their teams,
contracts, preferences, standard weekly schedules, time slots, absences, leave
requests and time logs, some of them scanned at a kiosk. The data is
deterministic: two separate executions produce the same result. The history
ends yesterday, on the clock of Paris; `extend` adds the days that passed since.
Accounts are created directly in the database, bypassing create_user, which
avoids generating 600 invitation emails or 600 audit log entries.
"""

import random
import secrets
from collections import defaultdict
from datetime import datetime, time, timedelta
from decimal import Decimal

import pyotp
from decouple import config
from django.contrib.auth.hashers import make_password
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.absences.models import Absence, LeaveRequest
from apps.audit.models import AuditLog
from apps.audit.services import record_many
from apps.clocks.models import Clock, Kiosk
from apps.clocks.selectors import LOCAL_TZ
from apps.corrections.models import CorrectionRequest
from apps.schedules.models import Schedule, ScheduleTemplate, WorkMode
from apps.system.models import SystemSettings
from apps.teams.models import Team, TeamMembership
from apps.users.models import User, UserPreferences, WorkContract
from core.crypto import encrypt
from core.holidays import holiday_name

DEMO_DOMAIN = "demoprimebank.test"
TEAM_PREFIX = "Équipe démo"
DEMO_PASSWORD = config("DEMO_PASSWORD")
TEAM_SIZE = 20
ADMIN_COUNT = 2
BATCH = 2000

AUDIT_ROLE_CHANGES = 10
AUDIT_REMOTE_DAYS = 21

# Keeps the managers' random draws away from the employees'.
MANAGER_KEY_BASE = 1000

PROFILE_WEIGHTS = [
    ("regular", 72),
    ("remote_partial", 14),
    ("part_time", 5),
    ("late", 4),
    ("remote_full", 2),
    ("long_absence", 2),
    ("forgetful", 1),
]

TEAM_ONE_PROFILES = {
    1: "regular",
    2: "late",
    3: "remote_partial",
    4: "long_absence",
    5: "part_time",
    6: "forgetful",
    7: "remote_full",
    8: "no_schedule",
    9: "overtime",
    10: "short_days",
    11: "pending_remote",
    12: "back_from_leave",
    13: "long_hours",
    14: "weekly_max",
    15: "short_rest",
    16: "weekend_worker",
    17: "unexcused",
    18: "trainee",
}

# One profile per legal rule, so no rule stays without a case on screen.
# They never take short leave: a missing day would drop their week back
# under the threshold they exist to cross. The 12 week average has no
# profile of its own, it only needs history: weekly_max crosses it too
# once the seed runs with --weeks 12.
COMPLIANCE_PROFILES = frozenset({"weekly_max", "short_rest", "weekend_worker"})

# Their case needs whole weeks: a public holiday would hide it.
HOLIDAY_WORKERS = COMPLIANCE_PROFILES | {"trainee"}

# Weekday short_rest leaves very late, so the next morning starts less
# than 11 h later.
SHORT_REST_DAY = 1

# Remote days are not evenly spread: Monday and Friday are the most wanted.
REMOTE_DAY_WEIGHTS = [(0, 25), (1, 15), (2, 15), (3, 15), (4, 30)]

REMOTE_PROFILES = frozenset({"remote_partial", "pending_remote"})

# Weekdays the long_hours profile goes past the 10 h legal limit.
LONG_DAYS = (1, 3)

SHORT_ABSENCE_TYPES = [
    Absence.Type.PAID_LEAVE,
    Absence.Type.RTT,
    Absence.Type.PAID_LEAVE,
    Absence.Type.SICK,
    Absence.Type.FAMILY,
    Absence.Type.UNPAID,
]

SENIORITY_WEIGHTS = [(0, 25), (1, 30), (3, 25), (6, 20)]

TRAINING_WEEKDAY = 3
TRAINING_SHARE = 0.08
UNEXCUSED_SHARE = 0.03
FORGETFUL_EVERY = 3
PENDING_MAX_AGE = 14

CORRECTION_REASONS = [
    "Oubli de pointer le départ",
    "Badge oublié, départ à l'heure habituelle",
    "Réunion tardive, départ non pointé",
    "Téléphone sans batterie au moment du départ",
]
REJECTION_COMMENT = "Heure de départ non confirmée, merci de préciser."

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

# Kiosks of the demo, kept inactive: they carry the history of the scans, but
# no screen can show their code and no code of theirs is ever accepted.
DEMO_KIOSKS = [
    ("Accueil (démo)", "Hall, rez-de-chaussée", 70),
    ("Plateau (démo)", "2e étage", 30),
]
# How a person uses the kiosk on office days: never, at arrival, or both ways.
KIOSK_HABITS = [("none", 40), ("arrival", 30), ("both", 30)]
# One pole mostly clocks from the app, so the team comparison has a contrast.
LOW_KIOSK_POLE = User.Pole.FINANCE
LOW_KIOSK_HABITS = [("none", 85), ("arrival", 10), ("both", 5)]
KIOSK_DAY_SHARE = 0.85

# Leave requests: every ordinary short leave was asked for and approved; a few
# people wait for an answer on a coming leave, a few more were turned down.
LEAVE_PENDING_SHARE = 0.12
LEAVE_REJECTED_SHARE = 0.05
LEAVE_PENDING_INDEX = 1
LEAVE_REJECTED_INDEX = 10
LEAVE_REQUEST_TYPES = [
    Absence.Type.PAID_LEAVE,
    Absence.Type.RTT,
    Absence.Type.PAID_LEAVE,
    Absence.Type.UNPAID,
]
LEAVE_REJECTION_COMMENT = (
    "Période déjà très demandée dans l'équipe, merci de proposer d'autres dates."
)
# Profiles whose planning is already taken by a long leave.
NO_LEAVE_REQUEST = frozenset({"long_absence", "back_from_leave", "no_schedule"})

# Written by seed_presence_today on the clocks of the day.
PRESENCE_MARKER = "seed_presence_today"
# A day counts as seeded when at least this share of the demo accounts clocked
# that day: a few accounts used live on the site do not make a seeded day.
SEEDED_DAY_SHARE = 0.2
SEEDED_LOOKBACK_DAYS = 70


class DemoDataExists(Exception):
    pass


class NoDemoData(Exception):
    pass


def local_today():
    """Today on the clock of Paris: the server runs in UTC."""
    return timezone.now().astimezone(LOCAL_TZ).date()


def demo_users():
    return User.objects.filter(email__endswith=f"@{DEMO_DOMAIN}")


@transaction.atomic
def reset():
    """Deletes all data associated with demo accounts.

    The audit lines of the demo accounts go first: actor is PROTECT, so
    they would block the deletion of the accounts. Lines written by real
    accounts are left alone.
    """
    users = demo_users()
    demo_ids = list(users.values_list("pk", flat=True))
    AuditLog.objects.filter(actor_id__in=demo_ids).purge_in_development()
    AuditLog.objects.filter(
        actor__isnull=True,
        entity_type="Clock",
        details__user__in=[str(pk) for pk in demo_ids],
    ).purge_in_development()
    CorrectionRequest.objects.filter(Q(requester__in=users) | Q(reviewer__in=users)).delete()
    Clock.objects.filter(user__in=users, replaces__isnull=False).delete()
    Clock.objects.filter(user__in=users).delete()
    LeaveRequest.objects.filter(Q(requester__in=users) | Q(reviewer__in=users)).delete()
    Absence.objects.filter(Q(user__in=users) | Q(created_by__in=users)).delete()
    Schedule.objects.filter(Q(user__in=users) | Q(created_by__in=users)).delete()
    ScheduleTemplate.objects.filter(Q(user__in=users) | Q(created_by__in=users)).delete()
    WorkContract.objects.filter(user__in=users).delete()
    TeamMembership.objects.filter(Q(user__in=users) | Q(team__manager__in=users)).delete()
    Team.objects.filter(Q(manager__in=users) | Q(name__startswith=f"{TEAM_PREFIX} ")).delete()
    count, _ = users.delete()
    Kiosk.objects.filter(
        name__in=[name for name, _, _ in DEMO_KIOSKS],
        is_active=False,
        clocks__isnull=True,
        clock_outs__isnull=True,
    ).delete()
    return count


def _pick(rng, weighted):
    """Weighted choice, kept here so every draw stays reproducible."""
    total = sum(weight for _, weight in weighted)
    draw = rng.randrange(total)
    for value, weight in weighted:
        draw -= weight
        if draw < 0:
            return value


def _profile_for(index):
    """Same index always gives the same profile, run after run."""
    if index in TEAM_ONE_PROFILES:
        return TEAM_ONE_PROFILES[index]
    return _pick(random.Random(f"profile:{index}"), PROFILE_WEIGHTS)


def _manager_profile(index):
    """Managers work too, with some variety but no edge case to demonstrate."""
    return "remote_partial" if index % 2 == 0 else "regular"


def employee_email(index):
    """The address of employee N, as _make_users builds it."""
    slug = "demo" if index <= len(TEAM_ONE_PROFILES) else _profile_for(index).replace("_", "-")
    return f"user.{slug}.{index:03d}@{DEMO_DOMAIN}"


def employee_emails(size):
    """Every employee address of a run of that size, in order.

    The load test cannot rebuild these on its own: past the scripted accounts
    the address carries the profile, which comes out of a weighted draw. It
    reads the list this returns instead.
    """
    workers = size - ADMIN_COUNT
    teams = max(1, -(-workers // TEAM_SIZE))
    return [employee_email(n) for n in range(1, workers - teams + 1)]


# What each demo account is there to show, in the order they appear.
DEMO_ACCOUNTS = [
    (1, "ponctuel, dossier complet"),
    (2, "retards réguliers"),
    (3, "télétravail 1 à 2 jours, demandes en attente"),
    (4, "absence longue (motif sensible, masqué au manager)"),
    (5, "temps partiel 28 h, contrat 35 h fermé"),
    (6, "oublis de pointage fréquents, corrections à tous les stades"),
    (7, "télétravail permanent"),
    (8, "aucun planning : complétude indisponible"),
    (9, "heures supplémentaires élevées"),
    (10, "heures en dessous du contrat"),
    (11, "demandes de télétravail passées restées sans réponse"),
    (12, "retour d'absence imminent"),
    (13, "journées de plus de 10 h : alerte légale"),
    (14, "6 jours par semaine : plus de 48 h, sans dépasser 10 h par jour"),
    (15, "fin de journée très tardive : moins de 11 h de repos le lendemain"),
    (16, "travaille le samedi et le dimanche : pas de repos de 35 h d'affilée"),
    (17, "absences injustifiées : jours planifiés sans pointage ni absence"),
    (18, "formation un jeudi sur deux, pointée comme une journée de travail"),
]


def _remote_days_for(key, profile):
    """A person keeps the same remote days every week."""
    if profile == "remote_full":
        return {0, 1, 2, 3, 4}
    if profile not in REMOTE_PROFILES:
        return set()
    rng = random.Random(f"remote:{key}")
    days = {_pick(rng, REMOTE_DAY_WEIGHTS)}
    if rng.random() < 0.45:
        days.add(_pick(rng, REMOTE_DAY_WEIGHTS))
    return days


def _hire_date(user, today):
    """Seniority varies: some joined years ago, a few only this year."""
    rng = random.Random(f"hire:{user.email}")
    years = _pick(rng, SENIORITY_WEIGHTS)
    return today - timedelta(days=years * 365 + rng.randint(0, 340))


def _weekdays(start, end):
    day = start
    while day <= end:
        if day.weekday() < 5:
            yield day
        day += timedelta(days=1)


def _planned_days(profile, start, end):
    """Weekdays for almost everyone. Two profiles differ, and that is the point.

    weekly_max adds Saturday: six ordinary days pass 48 h in the week
    without any single day passing 10 h, so it proves one rule alone.
    weekend_worker adds both weekend days, so no 35 h rest fits in its
    week.
    """
    extra = {"weekly_max": (5,), "weekend_worker": (5, 6)}.get(profile, ())
    day = start
    while day <= end:
        closed = holiday_name(day) is not None and profile not in HOLIDAY_WORKERS
        if not closed and (day.weekday() < 5 or day.weekday() in extra):
            yield day
        day += timedelta(days=1)


def _slots_for(profile, day):
    """Half days at the weekend for weekend_worker.

    Enough to leave no 35 h gap in the week, short enough to keep that
    week under 48 h, which is another profile's case.
    """
    if profile == "weekend_worker" and day.weekday() >= 5:
        return SLOTS[:1]
    return SLOTS


def _at(day, moment, minutes=0):
    return datetime.combine(day, moment, tzinfo=LOCAL_TZ) + timedelta(minutes=minutes)


def _make_users(size, password):
    """Accounts named by role and profile: adminNNN, manager.pole.NNN, user.profile.NNN."""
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
        pole = POLES[(n - 1) % len(POLES)]
        managers.append(
            User(
                email=f"manager.{pole}.{n:03d}@{DEMO_DOMAIN}",
                first_name=FIRST_NAMES[n % len(FIRST_NAMES)],
                last_name=LAST_NAMES[(n * 7) % len(LAST_NAMES)],
                role=User.Role.MANAGER,
                pole=pole,
                password=password,
            )
        )
    for n in range(1, workers - teams_count + 1):
        employees.append(
            User(
                email=employee_email(n),
                first_name=FIRST_NAMES[n % len(FIRST_NAMES)],
                last_name=LAST_NAMES[(n * 7) % len(LAST_NAMES)],
                role=User.Role.EMPLOYEE,
                pole=POLES[((n - 1) // (TEAM_SIZE - 1)) % len(POLES)],
                password=password,
            )
        )
    User.objects.bulk_create(users + managers + employees, batch_size=BATCH)
    return users, managers, employees


def _make_teams(managers, employees, today):
    teams, memberships = [], []
    per_team = TEAM_SIZE - 1
    for index, manager in enumerate(managers):
        members = employees[index * per_team : (index + 1) * per_team]
        team = Team(
            name=f"{TEAM_PREFIX} {index + 1:02d}",
            description=f"Pôle {manager.get_pole_display()}",
            manager=manager,
        )
        teams.append(team)
        memberships += [
            TeamMembership(team=team, user=m, joined_at=_hire_date(m, today)) for m in members
        ]
    Team.objects.bulk_create(teams, batch_size=BATCH)
    TeamMembership.objects.bulk_create(memberships, batch_size=BATCH)
    return teams


def _make_contracts(admins, managers, employees, today):
    """One open contract per person; part timers may carry a closed 35 h one."""
    rows = [
        WorkContract(user=user, start_date=_hire_date(user, today), weekly_hours=Decimal("35"))
        for user in admins + managers
    ]
    for index, user in enumerate(employees, start=1):
        profile = _profile_for(index)
        hired = _hire_date(user, today)
        hours = Decimal("28") if profile == "part_time" else Decimal("35")
        rng = random.Random(f"contract:{user.email}")
        if profile == "part_time" and rng.random() < 0.5:
            switch = today - timedelta(days=rng.randint(120, 400))
            if switch > hired:
                rows.append(
                    WorkContract(
                        user=user,
                        start_date=hired,
                        end_date=switch - timedelta(days=1),
                        weekly_hours=Decimal("35"),
                    )
                )
                hired = switch
        rows.append(WorkContract(user=user, start_date=hired, weekly_hours=hours))
    return rows


def _absence_for(key, profile, history_start, history_end, today):
    """Long absences span the whole period; short ones are ordinary time off."""
    if profile in COMPLIANCE_PROFILES or profile == "trainee":
        return None, set()
    rng = random.Random(f"absence:{key}")
    if profile == "long_absence":
        kind = Absence.Type.SICK if key % 2 else Absence.Type.PAID_LEAVE
        start = history_start - timedelta(days=rng.randint(20, 90))
        end = today + timedelta(days=rng.randint(10, 60))
        return kind, {start + timedelta(days=n) for n in range((end - start).days + 1)}
    if profile == "back_from_leave":
        start = today - timedelta(days=rng.randint(10, 25))
        end = today + timedelta(days=rng.randint(0, 2))
        return Absence.Type.PAID_LEAVE, {
            start + timedelta(days=n) for n in range((end - start).days + 1)
        }
    if rng.random() > 0.34:
        return None, set()
    kind = SHORT_ABSENCE_TYPES[rng.randrange(len(SHORT_ABSENCE_TYPES))]
    span = rng.choice([1, 1, 2, 3, 5])
    window = (history_end - history_start).days - span
    start = history_start + timedelta(days=rng.randint(0, max(window, 0)))
    return kind, {start + timedelta(days=n) for n in range(span)}


def _remote_status(key, day, today, mode, profile):
    """Upcoming remote days carry a request: pending if close, decided otherwise.

    One profile keeps its past requests pending: nobody ever answered them, and
    that is what the late request alert reports.
    """
    if mode != WorkMode.REMOTE:
        return ""
    if day <= today:
        return Schedule.RemoteStatus.PENDING if profile == "pending_remote" else ""
    rng = random.Random(f"remote-status:{key}:{day.isoformat()}")
    if (day - today).days <= 14 and rng.random() < 0.30:
        return Schedule.RemoteStatus.PENDING
    if rng.random() < 0.08:
        return Schedule.RemoteStatus.REJECTED
    return Schedule.RemoteStatus.APPROVED


def _training_days(key, profile, start, end):
    """Every other Thursday for the trainee, a single day for a few others."""
    if profile in COMPLIANCE_PROFILES:
        return set()
    days = list(_weekdays(start, end))
    if profile == "trainee":
        return {
            day
            for day in days
            if day.weekday() == TRAINING_WEEKDAY and day.toordinal() // 7 % 2 == 0
        }
    rng = random.Random(f"training:{key}")
    return {days[rng.randrange(len(days))]} if rng.random() < TRAINING_SHARE else set()


def _unexcused_days(key, profile, start, end, excluded):
    """Planned work days left without a clock and without an absence."""
    if profile in COMPLIANCE_PROFILES:
        return set()
    rng = random.Random(f"unexcused:{key}")
    count = 2 if profile == "unexcused" else int(rng.random() < UNEXCUSED_SHARE)
    days = [
        day for day in _weekdays(start, end) if day not in excluded and holiday_name(day) is None
    ]
    return set(rng.sample(days, min(count, len(days))))


def _day_type(day, kind, on_leave, training):
    """Sick days show as sick in the planning, not as ordinary leave."""
    if day in on_leave:
        return Schedule.Type.SICK if kind == Absence.Type.SICK else Schedule.Type.LEAVE
    if day in training:
        return Schedule.Type.TRAINING
    return Schedule.Type.WORK


def _planned_people(employees, managers):
    """Everyone who gets a planning, with their profile and their draw key.

    Managers are planned too: a manager who opens his own planning and finds an
    empty week has no reason to trust the rest of the screen.
    """
    people = [(user, _profile_for(n), n) for n, user in enumerate(employees, start=1)]
    people += [
        (user, _manager_profile(n), MANAGER_KEY_BASE + n)
        for n, user in enumerate(managers, start=1)
    ]
    return people


def _plan_and_clock(people, admin, history_start, history_end, plan_end, kiosks):
    """Typical week, time slots, absences, and clock-ins/clock-outs, with realistic variations."""
    today = local_today()
    templates, schedules, absences, clocks = [], [], [], []
    for user, profile, key in people:
        remote_days = _remote_days_for(key, profile)
        kind, on_leave = _absence_for(key, profile, history_start, history_end, today)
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
        if profile == "no_schedule":
            continue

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
        training = _training_days(key, profile, history_start, plan_end)
        unexcused = _unexcused_days(key, profile, history_start, history_end, on_leave | training)
        for day in _planned_days(profile, history_start, plan_end):
            remote = day.weekday() in remote_days and day not in training
            mode = WorkMode.REMOTE if remote else WorkMode.OFFICE
            day_type = _day_type(day, kind, on_leave, training)
            status = _remote_status(key, day, today, mode, profile)
            for start, end in _slots_for(profile, day):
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
            if day > history_end or day in on_leave or day in unexcused:
                continue
            clocks += _day_of_clocks(user, day, mode, profile, kiosks)
    ScheduleTemplate.objects.bulk_create(templates, batch_size=BATCH)
    Schedule.objects.bulk_create(schedules, batch_size=BATCH)
    Absence.objects.bulk_create(absences, batch_size=BATCH)
    Clock.objects.bulk_create(clocks, batch_size=BATCH)
    return templates, schedules, absences, clocks


def _evening_offset(rng, profile, day):
    """Minutes added to the planned end of the afternoon slot."""
    if profile == "overtime":
        return rng.randint(45, 110)
    if profile == "short_days":
        return -rng.randint(55, 95)
    if profile == "long_hours" and day.weekday() in LONG_DAYS:
        return rng.randint(200, 260)
    if profile == "weekly_max":
        return rng.randint(120, 150)
    if profile == "short_rest" and day.weekday() == SHORT_REST_DAY:
        return rng.randint(340, 380)
    return rng.randint(-10, 25)


def _demo_kiosks():
    """The demo kiosks, created on first use, never active."""
    kiosks = []
    for name, location, _ in DEMO_KIOSKS:
        kiosk = Kiosk.objects.filter(name=name, is_active=False).first()
        if kiosk is None:
            kiosk = Kiosk.objects.create(
                name=name,
                location=location,
                totp_secret=encrypt(pyotp.random_base32()),
                # Hash of a key nobody keeps: no screen can ever sign in as it.
                device_key_hash=secrets.token_hex(32),
                is_active=False,
            )
        kiosks.append(kiosk)
    return kiosks


def _kiosk_habit(user):
    """Same person, same habit and same favourite kiosk, run after run."""
    rng = random.Random(f"kiosk-habit:{user.email}")
    habits = LOW_KIOSK_HABITS if user.pole == LOW_KIOSK_POLE else KIOSK_HABITS
    habit = _pick(rng, habits)
    favourite = _pick(rng, [(index, weight) for index, (_, _, weight) in enumerate(DEMO_KIOSKS)])
    return habit, favourite


def _scan_at_kiosk(clocks, user, day, mode, kiosks):
    """Marks the arrival, and for some the departure, as scanned at a kiosk.

    Only on office days: a kiosk stands in the office. Its own random draw,
    so the times of the clocks stay those of the runs before kiosks existed.
    """
    if not kiosks or mode != WorkMode.OFFICE or not clocks:
        return
    habit, favourite = _kiosk_habit(user)
    rng = random.Random(f"kiosk:{user.email}:{day.isoformat()}")
    if habit == "none" or rng.random() > KIOSK_DAY_SHARE:
        return
    kiosk = kiosks[favourite]
    first, last = clocks[0], clocks[-1]
    first.source, first.kiosk = Clock.Source.QR, kiosk
    if habit == "both" and last.clock_out is not None:
        last.clock_out_source, last.clock_out_kiosk = Clock.Source.QR, kiosk


def _day_of_clocks(user, day, mode, profile, kiosks=None):
    rng = random.Random(f"{user.email}:{day.isoformat()}")
    if profile == "late":
        late = rng.randint(12, 35) if rng.random() < 0.55 else rng.randint(-3, 6)
    elif profile == "regular":
        late = rng.randint(-4, 4)
    else:
        late = rng.randint(14, 30) if rng.random() < 0.08 else rng.randint(-6, 7)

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
        clock_out=_at(day, SLOTS[1][1], _evening_offset(rng, profile, day)),
    )
    if profile == "forgetful":
        forgets = day.toordinal() % FORGETFUL_EVERY == 0
    else:
        forgets = rng.random() < 0.015
    if forgets:
        afternoon.clock_out = None
        afternoon.status = Clock.Status.INCOMPLETE
        afternoon.needs_review = True
    clocks = [morning] if len(_slots_for(profile, day)) == 1 else [morning, afternoon]
    _scan_at_kiosk(clocks, user, day, mode, kiosks)
    return clocks


def _audit_moment(key, day):
    """A working hours instant on that local day, stable run after run."""
    return _at(day, time(8, 30), random.Random(f"audit:{key}").randint(0, 9 * 60))


def _audit_row(*, actor, action, entity_type, entity_id, details, key, day):
    return {
        "actor": actor,
        "action": action,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "details": details,
        "occurred_at": _audit_moment(key, day),
    }


def _audit_creations(admins, people, days):
    """One line per account, in the shape create_user writes."""
    return [
        _audit_row(
            actor=admins[index % len(admins)],
            action=AuditLog.Action.USER_CREATED,
            entity_type="User",
            entity_id=user.id,
            details={"role": user.role},
            key=f"created:{user.email}",
            day=days[index % len(days)],
        )
        for index, user in enumerate(people)
    ]


def _audit_promotions(admins, managers, days):
    """A few managers came up from employee, in the shape update_user writes."""
    return [
        _audit_row(
            actor=admins[0],
            action=AuditLog.Action.ROLE_CHANGED,
            entity_type="User",
            entity_id=manager.id,
            details={"from": User.Role.EMPLOYEE, "to": User.Role.MANAGER},
            key=f"promoted:{manager.email}",
            day=days[index % len(days)],
        )
        for index, manager in enumerate(managers[:AUDIT_ROLE_CHANGES])
    ]


def _audit_teams(admins, teams, days):
    """One line per team, plus one manager reassignment on the first one."""
    rows = [
        _audit_row(
            actor=admins[0],
            action=AuditLog.Action.TEAM_CREATED,
            entity_type="Team",
            entity_id=team.id,
            details={"manager": str(team.manager_id)},
            key=f"team:{team.name}",
            day=days[index % len(days)],
        )
        for index, team in enumerate(teams)
    ]
    if len(teams) > 1:
        rows.append(
            _audit_row(
                actor=admins[0],
                action=AuditLog.Action.TEAM_MANAGER_REASSIGNED,
                entity_type="Team",
                entity_id=teams[0].id,
                details={"from": str(teams[-1].manager_id), "to": str(teams[0].manager_id)},
                key="reassigned",
                day=days[-1],
            )
        )
    return rows


def _team_index_of(employees):
    """Which team each employee landed in, as _make_teams sliced them."""
    per_team = TEAM_SIZE - 1
    return {user.id: index // per_team for index, user in enumerate(employees)}


def _audit_memberships(managers, employees, teams, days):
    """One line per attachment, in the shape add_member writes."""
    team_of = _team_index_of(employees)
    return [
        _audit_row(
            actor=managers[team_of[user.id]],
            action=AuditLog.Action.TEAM_MEMBERSHIP_CHANGED,
            entity_type="Team",
            entity_id=teams[team_of[user.id]].id,
            details={"user": str(user.id), "change": "added"},
            key=f"member:{user.email}",
            day=days[index % len(days)],
        )
        for index, user in enumerate(employees)
    ]


def _audit_absences(admins, absences, days):
    """One line per absence, in the shape create_absence writes."""
    return [
        _audit_row(
            actor=admins[0],
            action=AuditLog.Action.ABSENCE_CHANGED,
            entity_type="Absence",
            entity_id=absence.id,
            details={
                "user": str(absence.user_id),
                "change": "created",
                "start_date": absence.start_date.isoformat(),
                "end_date": absence.end_date.isoformat(),
            },
            key=f"absence:{absence.id}",
            day=days[index % len(days)],
        )
        for index, absence in enumerate(absences)
    ]


DECIDED_STATUSES = (Schedule.RemoteStatus.APPROVED, Schedule.RemoteStatus.REJECTED)


def _audit_remote_decisions(managers, employees, teams, schedules, days, today):
    """One line per decided remote day, in the shape decide_remote writes.

    One day, not one slot: both slots of a day carry the same decision, and a
    line per slot would bury the rest of the journal. Managers are left out,
    since nobody rules on their own remote days.
    """
    team_of = _team_index_of(employees)
    horizon = today + timedelta(days=AUDIT_REMOTE_DAYS)
    seen, rows = set(), []
    for slot in schedules:
        if slot.remote_status not in DECIDED_STATUSES or slot.date > horizon:
            continue
        if slot.user_id not in team_of or (slot.user_id, slot.date) in seen:
            continue
        seen.add((slot.user_id, slot.date))
        rows.append(
            _audit_row(
                actor=managers[team_of[slot.user_id]],
                action=AuditLog.Action.SCHEDULE_CHANGED,
                entity_type="Schedule",
                entity_id=slot.id,
                details={"user": str(slot.user_id), "change": f"remote_{slot.remote_status}"},
                key=f"remote:{slot.user_id}:{slot.date.isoformat()}",
                day=days[len(rows) % len(days)],
            )
        )
    return rows


def _reviewers(admins, managers, employees):
    """Who decides each person's corrections: their manager, or an admin."""
    team_of = _team_index_of(employees)
    reviewer_of = {user.id: managers[team_of[user.id]] for user in employees}
    reviewer_of.update({manager.id: admins[0] for manager in managers})
    return reviewer_of


def _correction_status(rank, age):
    """Newest forgotten clock still to fix, the next one waiting, older ones decided."""
    if rank == 0:
        return None
    if rank == 1 and age <= PENDING_MAX_AGE:
        return CorrectionRequest.Status.PENDING
    if rank == 3:
        return CorrectionRequest.Status.REJECTED
    return CorrectionRequest.Status.APPROVED


def _correction_for(clock, status, reviewer, now):
    """One request on a forgotten clock, decided the way approve and reject do."""
    day = clock.clock_in.astimezone(LOCAL_TZ).date()
    rng = random.Random(f"correction:{clock.user.email}:{day.isoformat()}")
    asked = min(_at(day + timedelta(days=1), time(9, 0), rng.randint(0, 120)), now)
    request = CorrectionRequest(
        requester=clock.user,
        original_clock=clock,
        proposed_clock_in=clock.clock_in,
        proposed_clock_out=_at(day, SLOTS[1][1], rng.randint(-10, 25)),
        reason=CORRECTION_REASONS[rng.randrange(len(CORRECTION_REASONS))],
        status=status,
        created_at=asked,
    )
    if status == CorrectionRequest.Status.PENDING:
        return request, None
    request.reviewer = reviewer
    request.decided_at = min(asked + timedelta(hours=rng.randint(2, 30)), now)
    if status == CorrectionRequest.Status.REJECTED:
        request.decision_comment = REJECTION_COMMENT
        return request, None
    request.resulting_clock = Clock(
        user=clock.user,
        clock_in=request.proposed_clock_in,
        clock_out=request.proposed_clock_out,
        work_mode=clock.work_mode,
        justification=request.reason,
        replaces=clock,
    )
    clock.status = Clock.Status.SUPERSEDED
    return request, request.resulting_clock


def _correct_forgotten(clocks, reviewer_of, today, now):
    """Correction requests on the forgotten clocks, ranked newest first per person."""
    forgotten = defaultdict(list)
    for clock in clocks:
        if clock.needs_review:
            forgotten[clock.user_id].append(clock)
    requests, replacements = [], []
    for user_clocks in forgotten.values():
        user_clocks.sort(key=lambda clock: clock.clock_in, reverse=True)
        for rank, clock in enumerate(user_clocks):
            age = (today - clock.clock_in.astimezone(LOCAL_TZ).date()).days
            status = _correction_status(rank, age)
            if status is None:
                continue
            request, replacement = _correction_for(clock, status, reviewer_of[clock.user_id], now)
            requests.append(request)
            if replacement is not None:
                replacements.append(replacement)
    superseded = [clock.replaces for clock in replacements]
    Clock.objects.bulk_update(superseded, ["status"], batch_size=BATCH)
    Clock.objects.bulk_create(replacements, batch_size=BATCH)
    asked = {request.id: request.created_at for request in requests}
    CorrectionRequest.objects.bulk_create(requests, batch_size=BATCH)
    for request in requests:
        request.created_at = asked[request.id]
    CorrectionRequest.objects.bulk_update(requests, ["created_at"], batch_size=BATCH)
    return requests


def _audit_forgotten(clocks, after_hours, now):
    """One line per forgotten clock, in the shape mark_forgotten_clocks writes."""
    rows = []
    for clock in clocks:
        if not clock.needs_review:
            continue
        rng = random.Random(f"forgotten:{clock.user.email}:{clock.clock_in.isoformat()}")
        moment = clock.clock_in + timedelta(hours=after_hours, minutes=rng.randint(0, 4))
        rows.append(
            {
                "actor": None,
                "action": AuditLog.Action.CLOCK_MARKED_INCOMPLETE,
                "entity_type": "Clock",
                "entity_id": clock.id,
                "details": {"user": str(clock.user_id)},
                "occurred_at": min(moment, now),
            }
        )
    return rows


def _audit_corrections(requests):
    """One line per decided request, in the shape approve and reject write."""
    rows = []
    for request in requests:
        if request.status == CorrectionRequest.Status.PENDING:
            continue
        details = {"decision": request.status}
        if request.status == CorrectionRequest.Status.APPROVED:
            details["original_clock"] = str(request.original_clock_id)
            details["resulting_clock"] = str(request.resulting_clock_id)
        details.update(
            {
                "user": str(request.requester_id),
                "before_in": request.original_clock.clock_in.isoformat(),
                "before_out": None,
                "after_in": request.proposed_clock_in.isoformat(),
                "after_out": request.proposed_clock_out.isoformat(),
            }
        )
        rows.append(
            {
                "actor": request.reviewer,
                "action": AuditLog.Action.CORRECTION_DECIDED,
                "entity_type": "CorrectionRequest",
                "entity_id": request.id,
                "details": details,
                "occurred_at": request.decided_at,
            }
        )
    return rows


def _audit_rows(*, admins, managers, employees, teams, absences, schedules, history_start, today):
    """Audit lines for what the seed really did, spread over the window.

    Only actions the seed performs are journaled, and only through the
    allow-list of the real services, so the audit screen has a single shape
    to display.
    """
    # Stops at yesterday, like the clock history: a journal must not hold
    # lines dated later than the moment it is read.
    days = list(_weekdays(history_start, today - timedelta(days=1))) or [history_start]
    return (
        _audit_creations(admins, admins + managers + employees, days)
        + _audit_promotions(admins, managers, days)
        + _audit_teams(admins, teams, days)
        + _audit_memberships(managers, employees, teams, days)
        + _audit_absences(admins, absences, days)
        + _audit_remote_decisions(managers, employees, teams, schedules, days, today)
    )


def _asked_at(day, rng, now):
    """A request sent during office hours on that day, never in the future."""
    return min(_at(day, time(9, 0), rng.randint(0, 480)), now)


def _next_weekdays(start, count):
    """`count` weekdays from `start`, skipping weekends and public holidays."""
    days, day = [], start
    while len(days) < count:
        if day.weekday() < 5 and holiday_name(day) is None:
            days.append(day)
        day += timedelta(days=1)
    return days


def _coming_leave(rng, today):
    """A few weekdays, two to six weeks ahead."""
    days = _next_weekdays(today + timedelta(days=rng.randint(14, 42)), rng.choice([1, 2, 3, 5]))
    return days[0], days[-1]


def _leave_requests(people, reviewer_of, absences, today, now):
    """Leave requests at every stage, decided by the person's manager.

    Each ordinary short leave of an employee was requested and approved: the
    request points at the absence it became. Sick leave is declared, never
    requested, and stays without a request.
    """
    employees = {user.id: (profile, key) for user, profile, key in people if key < MANAGER_KEY_BASE}
    requestable = {value for value, _ in LeaveRequest.REQUESTABLE_TYPES}
    requests = []
    for absence in absences:
        if absence.user_id not in employees or absence.type not in requestable:
            continue
        if employees[absence.user_id][0] in NO_LEAVE_REQUEST:
            continue
        rng = random.Random(f"leave-approved:{absence.id}")
        asked = _asked_at(absence.start_date - timedelta(days=rng.randint(10, 35)), rng, now)
        requests.append(
            LeaveRequest(
                requester=absence.user,
                reviewer=reviewer_of[absence.user_id],
                absence=absence,
                type=absence.type,
                start_date=absence.start_date,
                end_date=absence.end_date,
                status=LeaveRequest.Status.APPROVED,
                created_at=asked,
                decided_at=min(asked + timedelta(hours=rng.randint(2, 48)), now),
            )
        )
    for user, profile, key in people:
        if key >= MANAGER_KEY_BASE or profile in NO_LEAVE_REQUEST:
            continue
        rng = random.Random(f"leave-request:{key}")
        kind = LEAVE_REQUEST_TYPES[rng.randrange(len(LEAVE_REQUEST_TYPES))]
        start, end = _coming_leave(rng, today)
        asked = _asked_at(today - timedelta(days=rng.randint(1, 6)), rng, now)
        if key == LEAVE_PENDING_INDEX or rng.random() < LEAVE_PENDING_SHARE:
            requests.append(
                LeaveRequest(
                    requester=user,
                    type=kind,
                    start_date=start,
                    end_date=end,
                    created_at=asked,
                )
            )
        elif key == LEAVE_REJECTED_INDEX or rng.random() < LEAVE_REJECTED_SHARE:
            requests.append(
                LeaveRequest(
                    requester=user,
                    reviewer=reviewer_of[user.id],
                    type=kind,
                    start_date=start,
                    end_date=end,
                    status=LeaveRequest.Status.REJECTED,
                    created_at=asked,
                    decided_at=min(asked + timedelta(hours=rng.randint(2, 30)), now),
                    decision_comment=LEAVE_REJECTION_COMMENT,
                )
            )
    asked = {request.id: request.created_at for request in requests}
    LeaveRequest.objects.bulk_create(requests, batch_size=BATCH)
    # created_at is set on insert: put back the day each request was sent.
    for request in requests:
        request.created_at = asked[request.id]
    LeaveRequest.objects.bulk_update(requests, ["created_at"], batch_size=BATCH)
    return requests


def _last_seeded_day(users, today):
    """The latest day most demo accounts clocked, or None without any demo history."""
    since = _at(today - timedelta(days=SEEDED_LOOKBACK_DAYS), time.min)
    people = defaultdict(set)
    for user_id, clock_in in (
        Clock.objects.filter(user__in=users, clock_in__gte=since)
        .exclude(justification=PRESENCE_MARKER)
        .values_list("user_id", "clock_in")
    ):
        people[clock_in.astimezone(LOCAL_TZ).date()].add(user_id)
    threshold = max(1, SEEDED_DAY_SHARE * users.count())
    seeded = [day for day, who in people.items() if len(who) >= threshold]
    return max(seeded, default=None)


def _demo_people_again():
    """The planned demo accounts with their profile and draw key, read back from their address."""
    people = []
    for user in demo_users().exclude(role=User.Role.ADMIN):
        number = int(user.email.split("@")[0].rsplit(".", 1)[-1])
        if user.role == User.Role.MANAGER:
            people.append((user, _manager_profile(number), MANAGER_KEY_BASE + number))
        else:
            people.append((user, _profile_for(number), number))
    return people


@transaction.atomic
def extend():
    """Adds the clocks of the days that passed since the last demo clock, up to yesterday.

    The last seeded day is the latest one most demo accounts clocked, so a few
    accounts used live on the site do not hide the days still to fill.
    Nothing else moves: accounts, teams, plannings, requests and the audit log
    stay as the last seed left them. A day is clocked when its planning says
    work or training and no absence covers it, so the planning stays the
    source of truth. Days already clocked, by seed_presence_today or by hand
    on the site, are left alone.
    """
    users = demo_users()
    today = local_today()
    last = _last_seeded_day(users, today)
    if last is None:
        raise NoDemoData
    start = last + timedelta(days=1)
    end = today - timedelta(days=1)
    if start > end:
        return {"days": 0, "clocks": 0}

    planned = defaultdict(dict)
    for schedule in Schedule.objects.filter(
        user__in=users,
        date__range=(start, end),
        type__in=[Schedule.Type.WORK, Schedule.Type.TRAINING],
    ):
        planned[schedule.user_id][schedule.date] = schedule.work_mode
    away = defaultdict(set)
    for absence in Absence.objects.filter(user__in=users, start_date__lte=end, end_date__gte=start):
        day = max(absence.start_date, start)
        while day <= min(absence.end_date, end):
            away[absence.user_id].add(day)
            day += timedelta(days=1)
    clocked = defaultdict(set)
    for user_id, clock_in in Clock.objects.filter(
        user__in=users, clock_in__gte=_at(start, time.min), clock_in__lt=_at(end, time.max)
    ).values_list("user_id", "clock_in"):
        clocked[user_id].add(clock_in.astimezone(LOCAL_TZ).date())

    kiosks = _demo_kiosks()
    clocks = []
    for user, profile, _ in _demo_people_again():
        for day, mode in sorted(planned[user.id].items()):
            if day in away[user.id] or day in clocked[user.id]:
                continue
            clocks += _day_of_clocks(user, day, mode, profile, kiosks)
    Clock.objects.bulk_create(clocks, batch_size=BATCH)
    return {"days": (end - start).days + 1, "clocks": len(clocks)}


@transaction.atomic
def seed(*, size=600, weeks=4):
    if demo_users().exists():
        raise DemoDataExists
    today = local_today()
    this_monday = today - timedelta(days=today.weekday())
    history_start = this_monday - timedelta(weeks=weeks)
    plan_end = this_monday + timedelta(weeks=8)

    admins, managers, employees = _make_users(size, make_password(DEMO_PASSWORD))
    everyone = admins + managers + employees
    UserPreferences.objects.bulk_create(
        [UserPreferences(user=u) for u in everyone], batch_size=BATCH
    )
    WorkContract.objects.bulk_create(
        _make_contracts(admins, managers, employees, today), batch_size=BATCH
    )
    teams = _make_teams(managers, employees, today)
    people = _planned_people(employees, managers)
    templates, schedules, absences, clocks = _plan_and_clock(
        people,
        admins[0],
        history_start,
        history_end=today - timedelta(days=1),
        plan_end=plan_end,
        kiosks=_demo_kiosks(),
    )
    now = timezone.now()
    reviewer_of = _reviewers(admins, managers, employees)
    corrections = _correct_forgotten(clocks, reviewer_of, today, now)
    leave_requests = _leave_requests(people, reviewer_of, absences, today, now)
    after_hours = SystemSettings.load().incomplete_after_hours
    audit = record_many(
        _audit_rows(
            admins=admins,
            managers=managers,
            employees=employees,
            teams=teams,
            absences=absences,
            schedules=schedules,
            history_start=history_start,
            today=today,
        )
        + _audit_forgotten(clocks, after_hours, now)
        + _audit_corrections(corrections)
    )
    return {
        "users": len(everyone),
        "teams": len(teams),
        "templates": len(templates),
        "schedules": len(schedules),
        "absences": len(absences),
        "clocks": len(clocks),
        "kiosk_scans": sum(clock.source == Clock.Source.QR for clock in clocks),
        "corrections": len(corrections),
        "leave_requests": len(leave_requests),
        "audit": len(audit),
    }
