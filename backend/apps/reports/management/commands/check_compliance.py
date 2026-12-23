from datetime import date, timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.reports import compliance
from apps.system.selectors import legal_limits
from apps.users.models import User


class Command(BaseCommand):
    help = "Détecte les dépassements de durée du travail et de repos, et notifie (cron quotidien)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--date",
            type=date.fromisoformat,
            help="Jour à contrôler (AAAA-MM-JJ). Par défaut : hier.",
        )

    def handle(self, *args, **options):
        day = options["date"] or timezone.localdate() - timedelta(days=1)
        found = sent = 0
        limits = legal_limits()
        for user in User.objects.filter(is_active=True):
            for violation in compliance.find_violations(user, day, day, limits):
                found += 1
                sent += compliance.notify(user, violation)
        self.stdout.write(
            self.style.SUCCESS(
                f"{day.isoformat()} : {found} dépassement(s), {sent} notification(s) envoyée(s)."
            )
        )
