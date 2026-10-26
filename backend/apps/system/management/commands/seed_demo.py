from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.system import demo_data


class Command(BaseCommand):
    help = "Crée des comptes fictifs avec équipes, plannings et pointages (démo, test de charge)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--users", type=int, default=600, help="Nombre de comptes (défaut 600)."
        )
        parser.add_argument(
            "--weeks", type=int, default=4, help="Semaines d'historique de pointage (défaut 4)."
        )
        parser.add_argument(
            "--reset", action="store_true", help="Supprime d'abord les données de démo existantes."
        )

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Refusé : seed_demo ne tourne qu'en développement (DEBUG=True).")
        if options["users"] < 2:
            raise CommandError("Il faut au moins 2 comptes (un admin et un employé).")
        if options["reset"]:
            removed = demo_data.reset()
            self.stdout.write(f"{removed} objet(s) de démo supprimé(s).")
        try:
            counts = demo_data.seed(size=options["users"], weeks=options["weeks"])
        except demo_data.DemoDataExists:
            raise CommandError("Des données de démo existent déjà : relancez avec --reset.")
        summary = ", ".join(f"{value} {name}" for name, value in counts.items())
        self.stdout.write(self.style.SUCCESS(f"Créé : {summary}."))
        self.stdout.write(
            f"Mot de passe commun : {demo_data.DEMO_PASSWORD}\n"
            f"  admin001@{demo_data.DEMO_DOMAIN}    administrateur\n"
            f"  manager001@{demo_data.DEMO_DOMAIN}  équipe 01 (user001 à user019)\n"
            f"  manager002@{demo_data.DEMO_DOMAIN}  équipe 02 (user020 à user038)\n"
            f"  user001@{demo_data.DEMO_DOMAIN}     ponctuel, dossier complet\n"
            f"  user002@{demo_data.DEMO_DOMAIN}     retards et oublis de sortie\n"
            f"  user003@{demo_data.DEMO_DOMAIN}     télétravail, demandes en attente\n"
            f"  user004@{demo_data.DEMO_DOMAIN}     arrêt maladie (motif sensible)\n"
            f"  user005@{demo_data.DEMO_DOMAIN}     28 h, congés payés"
        )
