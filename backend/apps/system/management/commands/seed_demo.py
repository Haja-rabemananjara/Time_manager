from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.system import demo_data

# Second barrier, independent of DEBUG: the seed must not reach a database
# that is not the local one. It catches the ordinary accident, an .env still
# pointing at a shared or remote server, which --reset would then empty. It is
# not a protection against production, where DEBUG is already False.
# "db" is the compose service name of the development database.
LOCAL_DB_HOSTS = ("", "localhost", "127.0.0.1", "db")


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
            "--extend",
            action="store_true",
            help="Ajoute seulement les pointages des jours passés depuis le dernier seed, "
            "sans rien supprimer.",
        )
        parser.add_argument(
            "--accounts-file",
            help="Écrit les adresses des employés dans ce fichier, pour les tests de charge.",
        )

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Refusé : seed_demo ne tourne qu'en développement (DEBUG=True).")
        host = settings.DATABASES["default"].get("HOST", "")
        if host not in LOCAL_DB_HOSTS:
            raise CommandError(f"Refusé : seed_demo ne vise pas une base distante ('{host}').")
        if options["users"] < 2:
            raise CommandError("Il faut au moins 2 comptes (un admin et un employé).")
        if options["extend"]:
            self._extend(options)
            return
        if options["reset"]:
            removed = demo_data.reset()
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

    def _extend(self, options):
        if options["reset"]:
            raise CommandError(
                "--extend et --reset ne vont pas ensemble : choisissez l'un des deux."
            )
        try:
            counts = demo_data.extend()
        except demo_data.NoDemoData:
            raise CommandError("Aucune donnée de démo à compléter : lancez d'abord seed_demo.")
        if counts["days"] == 0:
            self.stdout.write("Les données de démo sont déjà à jour jusqu'à hier.")
            return
        self.stdout.write(
            self.style.SUCCESS(
                f"Complété : {counts['clocks']} pointage(s) sur {counts['days']} jour(s), "
                "jusqu'à hier."
            )
        )

    def _write_accounts(self, destination, size):
        """One employee address per line, for the load test to read."""
        path = Path(destination)
        path.parent.mkdir(parents=True, exist_ok=True)
        addresses = demo_data.employee_emails(size)
        path.write_text("\n".join(addresses) + "\n", encoding="utf-8")
        return f"{len(addresses)} adresse(s) écrite(s) dans {path}."
