import datetime

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.notifications.alerts import due_alerts, due_setup_alerts
from apps.notifications.services import notify
from apps.users.models import User


class Command(BaseCommand):
    help = (
        "Envoie les alertes sur les pointages : journée longue, départ oublié, et pointage "
        "sans équipe ou sans contrat (toutes les 5 minutes). Peut être relancée : une alerte "
        "ne part qu'une fois."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--at",
            type=datetime.datetime.fromisoformat,
            help="Moment à simuler (AAAA-MM-JJTHH:MM+01:00). Par défaut : maintenant.",
        )

    def handle(self, *args, **options):
        now = options["at"] or timezone.now()
        alerts = [*due_alerts(now), *due_setup_alerts(now)]
        people = User.objects.in_bulk({alert.user_id for alert in alerts})
        sent = 0
        for alert in alerts:
            _, created = notify(
                people[alert.user_id],
                alert.type,
                alert.payload,
                channels=["in_app"],
                dedup_key=alert.dedup_key,
            )
            sent += created
        self.stdout.write(self.style.SUCCESS(f"{len(alerts)} alerte(s) due(s), {sent} envoyée(s)."))
