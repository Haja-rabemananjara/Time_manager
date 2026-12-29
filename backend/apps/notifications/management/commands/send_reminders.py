import datetime

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.notifications.reminders import due_reminders
from apps.notifications.services import notify
from apps.users.models import User


class Command(BaseCommand):
    help = (
        "Envoie les rappels de pointage dus maintenant (toutes les 5 minutes). "
        "Peut être relancée : un rappel déjà envoyé ne part pas deux fois."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--at",
            type=datetime.datetime.fromisoformat,
            help="Moment à simuler (AAAA-MM-JJTHH:MM+01:00). Par défaut : maintenant.",
        )

    def handle(self, *args, **options):
        now = options["at"] or timezone.now()
        reminders = due_reminders(now)
        people = User.objects.in_bulk({reminder.user_id for reminder in reminders})
        sent = 0
        for reminder in reminders:
            _, created = notify(
                people[reminder.user_id],
                reminder.type,
                reminder.payload,
                channels=["in_app"],
                dedup_key=reminder.dedup_key,
            )
            sent += created
        self.stdout.write(
            self.style.SUCCESS(f"{len(reminders)} rappel(s) dû(s), {sent} envoyé(s).")
        )
