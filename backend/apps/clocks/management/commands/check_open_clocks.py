import datetime

from django.core.management.base import BaseCommand, CommandError
from django.db.models import Count

from apps.clocks.models import Clock


class Command(BaseCommand):
    help = (
        "Vérifie qu'aucun utilisateur n'a deux pointages en cours, et avec --since "
        "qu'aucun n'a pointé deux fois depuis ce moment. Sort en erreur sinon "
        "(fin des tests de charge)."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--since",
            type=datetime.datetime.fromisoformat,
            help="Début du run (AAAA-MM-JJTHH:MM:SS+00:00) : compte aussi les arrivées doublées.",
        )

    def handle(self, *args, **options):
        # status=ACTIVE matters: a forgotten clock (INCOMPLETE) also has no
        # clock_out, and the seed makes some on other days on purpose.
        open_twice = (
            Clock.objects.filter(status=Clock.Status.ACTIVE, clock_out__isnull=True)
            .values("user")
            .annotate(n=Count("id"))
            .filter(n__gt=1)
            .count()
        )
        self.stdout.write(f"{open_twice} utilisateur(s) avec deux pointages en cours.")
        failed = open_twice > 0

        if options["since"]:
            started = Clock.objects.filter(clock_in__gte=options["since"])
            clocked_twice = started.values("user").annotate(n=Count("id")).filter(n__gt=1).count()
            self.stdout.write(
                f"{started.count()} pointage(s) depuis {options['since'].isoformat()}, "
                f"{clocked_twice} utilisateur(s) en double."
            )
            failed = failed or clocked_twice > 0

        if failed:
            raise CommandError("Doublon de pointage détecté.")
        self.stdout.write(self.style.SUCCESS("Aucun doublon."))
