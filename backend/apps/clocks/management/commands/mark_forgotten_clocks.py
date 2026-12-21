import datetime

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.clocks.services import mark_forgotten_clocks


class Command(BaseCommand):
    help = (
        "Marque incomplets les pointages restés ouverts depuis un jour précédent "
        "(toutes les 5 minutes). Aucune heure de départ n'est inventée."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--at",
            type=datetime.datetime.fromisoformat,
            help="Moment à simuler (AAAA-MM-JJTHH:MM+01:00). Par défaut : maintenant.",
        )

    def handle(self, *args, **options):
        marked = mark_forgotten_clocks(options["at"] or timezone.now())
        self.stdout.write(self.style.SUCCESS(f"{len(marked)} pointage(s) marqué(s) incomplet(s)."))
