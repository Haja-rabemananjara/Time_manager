"""Minimal development dataset (TM-75).

Six accounts across two teams, with contracts, schedules and deliberately
imperfect clocks: late arrivals, a forgotten clock-out, unclocked days and
one approved leave. Perfect data would push every KPI to 100% and show
nothing.

Separate from seed_demo , which targets 600 users for the defence.
Both are idempotent and use different names, so they can coexist.
"""

import datetime
import random

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.models import User, WorkContract

PASSWORD = "PrimeBank2026!"
DOMAIN = "primebank.example"
LOCAL_DB_HOSTS = ("localhost", "127.0.0.1", "db")

PEOPLE = [
    ("admin", "Ada", "Admin", User.Role.ADMIN, None),
    ("manager.support", "Marc", "Support", User.Role.MANAGER, "Support"),
    ("manager.finance", "Maya", "Finance", User.Role.MANAGER, "Finance"),
    ("alice", "Alice", "Martin", User.Role.EMPLOYEE, "Support"),
    ("bob", "Bob", "Durand", User.Role.EMPLOYEE, "Support"),
    ("chloe", "Chloe", "Bernard", User.Role.EMPLOYEE, "Finance"),
]

WEEKS = 4

# Par employé : (minutes de retard moyennes, jours non pointés, oublis de sortie)
# Les profils varient d'une semaine à l'autre pour produire une tendance.
PROFILES = {
    "alice": {"late": 2, "missing": 0, "forgotten": 0},
    "bob": {"late": 28, "missing": 1, "forgotten": 1},
    "chloe": {"late": 6, "missing": 0, "forgotten": 0},
}

# Chloe prend une semaine de congés (semaine 2, lundi au vendredi).
LEAVE_WEEKS = {"chloe": [2]}

SUMMARY = """
admin@primebank.example             admin     voit tout
manager.support@primebank.example   manager   Support (Alice, Bob)
manager.finance@primebank.example   manager   Finance (Chloe)
alice@primebank.example             employe   Support, semaine propre
bob@primebank.example               employe   Support, retards et oublis
chloe@primebank.example             employe   Finance, un conge valide
"""


class Command(BaseCommand):
    help = "Seeds a small, realistic dataset for local development."

    @transaction.atomic
    def handle(self, *args, **options):
        self._guard()
        hashed = make_password(PASSWORD)
        monday = self._last_full_week()

        users, _ = self._create_people(hashed, monday)
        for slug in PROFILES:
            self._seed_employee(users[slug], users["manager.support"], slug, monday)

        self.stdout.write(self.style.SUCCESS(f"Seeded 6 users, week of {monday}."))
        self.stdout.write(SUMMARY)
        self.stdout.write(f"Password for every account: {PASSWORD}")

    def _guard(self):
        """Two independent barriers: a seed must never reach a real database."""
        if not settings.DEBUG:
            raise CommandError("seed_dev only runs with DEBUG=True.")
        host = settings.DATABASES["default"]["HOST"]
        if host not in LOCAL_DB_HOSTS:
            raise CommandError(f"seed_dev refuses to run against host '{host}'.")

    def _last_full_week(self):
        """Monday of the first of the four weeks, all entirely in the past."""
        today = timezone.localdate()
        last_monday = today - datetime.timedelta(days=today.weekday() + 7)
        return last_monday - datetime.timedelta(weeks=WEEKS - 1)

    def _at(self, day, hour, minute=0):
        return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=LOCAL_TZ)

    def _create_people(self, hashed, monday):
        users, teams = {}, {}
        for slug, first, last, role, team_name in PEOPLE:
            users[slug], _ = User.objects.update_or_create(
                email=f"{slug}@{DOMAIN}",
                defaults={
                    "first_name": first,
                    "last_name": last,
                    "role": role,
                    "password": hashed,
                    "is_active": True,
                },
            )
            if team_name and role == User.Role.MANAGER:
                teams[team_name], _ = Team.objects.update_or_create(
                    name=team_name, defaults={"manager": users[slug]}
                )

        for slug, _, _, role, team_name in PEOPLE:
            if role == User.Role.EMPLOYEE:
                TeamMembership.objects.get_or_create(
                    team=teams[team_name], user=users[slug], defaults={"joined_at": monday}
                )
        return users, teams

    def _seed_employee(self, user, planner, slug, first_monday):
        WorkContract.objects.get_or_create(
            user=user, start_date=first_monday, defaults={"weekly_hours": 35}
        )
        profile = PROFILES[slug]
        leave_weeks = LEAVE_WEEKS.get(slug, [])
        rng = random.Random(slug)  # graine fixe : même jeu à chaque exécution

        for week in range(WEEKS):
            monday = first_monday + datetime.timedelta(weeks=week)
            on_leave = week in leave_weeks
            # Bob s'améliore légèrement au fil des semaines : la tendance monte.
            late_budget = max(0, profile["late"] - week * 5)

            for offset in range(5):
                day = monday + datetime.timedelta(days=offset)
                self._plan(user, planner, day, on_leave)
                if on_leave:
                    continue
                self._clock(user, day, rng, late_budget, profile, week, offset)

    def _plan(self, user, planner, day, on_leave):
        Schedule.objects.get_or_create(
            user=user,
            date=day,
            planned_start=datetime.time(9, 0),
            defaults={
                "planned_end": datetime.time(17, 0),
                "created_by": planner,
                "type": Schedule.Type.LEAVE if on_leave else Schedule.Type.WORK,
            },
        )

    def _clock(self, user, day, rng, late_budget, profile, week, offset):
        if Clock.objects.filter(user=user, clock_in__date=day).exists():
            return
        # Un jour non pointé par semaine pour les profils concernés, le vendredi.
        if profile["missing"] and offset == 4:
            return
        # Une sortie oubliée par semaine, le mercredi.
        forgotten = bool(profile["forgotten"]) and offset == 2 and week % 2 == 0

        minutes = rng.randint(0, late_budget) if late_budget else rng.randint(0, 4)
        Clock.objects.create(
            user=user,
            work_mode="remote" if offset == 3 else "office",
            clock_in=self._at(day, 9, minutes),
            clock_out=None if forgotten else self._at(day, 17),
            status=Clock.Status.INCOMPLETE if forgotten else Clock.Status.ACTIVE,
        )
