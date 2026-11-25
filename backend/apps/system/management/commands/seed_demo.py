from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.system import demo_data


class Command(BaseCommand):
    """
    Create dummy accounts with teams, schedules, and time tracking
    (for demos or load testing).
    """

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
        parser.add_argument(
            "--accounts-file",
            help="Écrit les adresses des employés dans ce fichier, pour les tests de charge.",
        )

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Refusé : seed_demo ne tourne qu'en développement (DEBUG=True).")
        if options["users"] < 2:
            raise CommandError("Il faut au moins 2 comptes (un admin et un employé).")
        if options["reset"]:
            try:
                removed = demo_data.reset()
            except demo_data.DemoDataInAuditLog:
                raise CommandError(
                    "Refusé : des comptes de démo figurent dans le journal d'audit, qui est "
                    "en ajout seul. Recréez la base de démo (docker compose down -v), "
                    "puis relancez seed_demo."
                )
            self.stdout.write(f"{removed} objet(s) de démo supprimé(s).")
        try:
            counts = demo_data.seed(size=options["users"], weeks=options["weeks"])
        except demo_data.DemoDataExists:
            raise CommandError("Des données de démo existent déjà : relancez avec --reset.")
        summary = ", ".join(f"{value} {name}" for name, value in counts.items())
        self.stdout.write(self.style.SUCCESS(f"Créé : {summary}."))
        if options["accounts_file"]:
            self.stdout.write(self._write_accounts(options["accounts_file"], options["users"]))
        self.stdout.write(f"Mot de passe commun : {demo_data.DEMO_PASSWORD}")
        self.stdout.write(f"  admin001@{demo_data.DEMO_DOMAIN}")
        for index, description in demo_data.DEMO_ACCOUNTS:
            self.stdout.write(f"  {demo_data.employee_email(index):<40} {description}")
        self.stdout.write("Les autres comptes portent leur profil dans leur adresse.")

    def _write_accounts(self, destination, size):
        """One employee address per line, for the load test to read."""
        path = Path(destination)
        path.parent.mkdir(parents=True, exist_ok=True)
        addresses = demo_data.employee_emails(size)
        path.write_text("\n".join(addresses) + "\n", encoding="utf-8")
        return f"{len(addresses)} adresse(s) écrite(s) dans {path}."
