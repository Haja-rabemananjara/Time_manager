"""Fills today's presence for the demo accounts (development only).

seed_demo and seed_dev write a clock history that stops before today, so on
the day of a demo every account reads as "absent" and the 3D office is empty.
This command gives each demo account a status for today, drawn at random but
reproducible per account and day:

    office 52 %, remote 12 %, left 8 %, leave 14 %, unavailable 3 %, absent 11 %

"office" and "remote" open a clock this morning, some office arrivals scanned
at a demo kiosk when seed_demo created them; "left" clocks in and out this
morning, so it only appears once the morning is over (earlier, it reads as
"office"); "leave" and "unavailable" create a one-day absence. Today is the
day of Paris. Accounts that already have a clock or an absence
today are left alone, so the command is safe to run twice. --reset removes
what it created for today and nothing else.
"""

import datetime
import random

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.absences.models import Absence
from apps.clocks.models import Clock, Kiosk
from apps.clocks.selectors import LOCAL_TZ
from apps.schedules.models import WorkMode
from apps.users.models import User

# The demo kiosks of seed_demo, kept inactive.
DEMO_KIOSK_SUFFIX = "(démo)"
KIOSK_SHARE = 0.4

DEMO_DOMAINS = ("demoprimebank.test", "primebank.example")
LOCAL_DB_HOSTS = ("localhost", "127.0.0.1", "db")

# Marks the clocks written here, so --reset never removes a real clock.
MARKER = "seed_presence_today"

WEIGHTS = [
    ("office", 52),
    ("remote", 12),
    ("left", 8),
    ("leave", 14),
    ("unavailable", 3),
    ("absent", 11),
]
LEAVE_TYPES = [Absence.Type.PAID_LEAVE, Absence.Type.RTT]


def _demo_people():
    by_domain = Q()
    for domain in DEMO_DOMAINS:
        by_domain |= Q(email__endswith=f"@{domain}")
    return User.objects.filter(by_domain, is_active=True).exclude(role=User.Role.ADMIN)


def _day_bounds(day):
    start = datetime.datetime.combine(day, datetime.time.min, tzinfo=LOCAL_TZ)
    return start, start + datetime.timedelta(days=1)


def _draw(rng):
    pick = rng.uniform(0, sum(weight for _, weight in WEIGHTS))
    # The last bucket is the fallback: a draw that is not caught earlier is "absent".
    for status, weight in WEIGHTS[:-1]:
        pick -= weight
        if pick < 0:
            return status
    return WEIGHTS[-1][0]


class Command(BaseCommand):
    help = "Gives the demo accounts a presence status for today (dev only)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset", action="store_true", help="Removes today's data written by this command."
        )

    @transaction.atomic
    def handle(self, *args, **options):
        self._guard()
        now = timezone.now()
        today = now.astimezone(LOCAL_TZ).date()
        day = _day_bounds(today)
        people = _demo_people()
        if options["reset"]:
            self.stdout.write(self._reset(people, today, day))
            return

        admin = User.objects.filter(role=User.Role.ADMIN).order_by("date_joined").first()
        if admin is None:
            raise CommandError("No admin account to sign the absences with.")

        busy = set(
            Clock.objects.filter(
                user__in=people, clock_in__gte=day[0], clock_in__lt=day[1]
            ).values_list("user_id", flat=True)
        ) | set(
            Absence.objects.filter(
                user__in=people, start_date__lte=today, end_date__gte=today
            ).values_list("user_id", flat=True)
        )

        kiosk = (
            Kiosk.objects.filter(name__endswith=DEMO_KIOSK_SUFFIX, is_active=False)
            .order_by("name")
            .first()
        )
        clocks, absences = [], []
        counts = {status: 0 for status, _ in WEIGHTS}
        for person in people.exclude(pk__in=busy):
            rng = random.Random(f"{person.email}:{today.isoformat()}")
            status = _draw(rng)
            if status in ("office", "remote", "left"):
                arrival = datetime.datetime.combine(
                    today, datetime.time(8, 30), tzinfo=LOCAL_TZ
                ) + datetime.timedelta(minutes=rng.randint(0, 75))
                clock = Clock(
                    user=person,
                    work_mode=WorkMode.REMOTE if status == "remote" else WorkMode.OFFICE,
                    clock_in=min(arrival, now - datetime.timedelta(minutes=1)),
                    justification=MARKER,
                )
                if status == "left":
                    departure = arrival + datetime.timedelta(minutes=rng.randint(180, 300))
                    if departure < now:
                        clock.clock_out = departure
                    else:
                        status = "office"  # The morning is not over yet.
                if kiosk and clock.work_mode == WorkMode.OFFICE and rng.random() < KIOSK_SHARE:
                    clock.source, clock.kiosk = Clock.Source.QR, kiosk
                clocks.append(clock)
            elif status in ("leave", "unavailable"):
                kind = rng.choice(LEAVE_TYPES) if status == "leave" else Absence.Type.SICK
                absences.append(
                    Absence(
                        user=person, created_by=admin, type=kind, start_date=today, end_date=today
                    )
                )
            counts[status] += 1

        Clock.objects.bulk_create(clocks)
        Absence.objects.bulk_create(absences)
        summary = ", ".join(f"{value} {name}" for name, value in counts.items())
        self.stdout.write(self.style.SUCCESS(f"Presence for {today}: {summary}."))
        if busy:
            self.stdout.write(f"{len(busy)} account(s) already had data today, left as is.")

    def _reset(self, people, today, day):
        clocks, _ = Clock.objects.filter(
            user__in=people, clock_in__gte=day[0], clock_in__lt=day[1], justification=MARKER
        ).delete()
        absences, _ = Absence.objects.filter(
            user__in=people, start_date=today, end_date=today
        ).delete()
        return f"Removed {clocks} clock(s) and {absences} one-day absence(s) for {today}."

    def _guard(self):
        """Two independent barriers: a seed must never reach a real database."""
        if not settings.DEBUG:
            raise CommandError("seed_presence_today only runs with DEBUG=True.")
        host = settings.DATABASES["default"]["HOST"]
        if host not in LOCAL_DB_HOSTS:
            raise CommandError(f"seed_presence_today refuses to run against host '{host}'.")
