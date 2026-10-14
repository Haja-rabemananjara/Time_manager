from django.core.management.base import BaseCommand

from apps.users.services import anonymize_expired_users


class Command(BaseCommand):
    help = "Anonymise les comptes désactivés depuis plus longtemps que le délai de conservation."

    def handle(self, *args, **options):
        count = anonymize_expired_users()
        self.stdout.write(self.style.SUCCESS(f"{count} compte(s) anonymisé(s)."))
