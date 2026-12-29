from django.core.management.base import BaseCommand

from apps.users.services import anonymize_expired_users, expired_accounts


class Command(BaseCommand):
    help = "Anonymise les comptes désactivés depuis plus longtemps que le délai de conservation."

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Compte les comptes concernés sans rien modifier.",
        )

    def handle(self, *args, **options):
        if options["dry_run"]:
            count = expired_accounts().count()
            self.stdout.write(f"{count} compte(s) à anonymiser. Rien n'a été modifié.")
            return
        count = anonymize_expired_users()
        self.stdout.write(self.style.SUCCESS(f"{count} compte(s) anonymisé(s)."))
