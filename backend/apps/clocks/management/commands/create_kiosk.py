from django.core.management.base import BaseCommand

from apps.clocks.kiosks import create_kiosk


class Command(BaseCommand):
    help = "Crée une borne de pointage et affiche sa clé, une seule fois."

    def add_arguments(self, parser):
        parser.add_argument("name", help="Nom affiché, par exemple Accueil.")
        parser.add_argument("--location", default="", help="Emplacement, par exemple Hall.")

    def handle(self, *args, **options):
        kiosk, raw_key = create_kiosk(name=options["name"], location=options["location"])
        self.stdout.write(self.style.SUCCESS(f"Borne {kiosk.name} créée ({kiosk.id})."))
        self.stdout.write(f"Clé de la borne, affichée une seule fois : {raw_key}")
