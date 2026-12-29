# pyright: reportAttributeAccessIssue=false

import datetime
from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from apps.clocks.models import Clock
from apps.notifications.alerts import due_setup_alerts
from apps.notifications.catalog import render_message
from apps.notifications.models import Notification
from apps.notifications.reminders import BUSINESS_TZ
from apps.teams.models import Team, TeamMembership
from apps.users.models import User, WorkContract
from apps.users.tests.factories import ManagerFactory, UserFactory

DAY = datetime.date(2026, 12, 16)
DAY_30_BEFORE = DAY - datetime.timedelta(days=30)
ONE_DAY = datetime.timedelta(days=1)


def at(hour, minute=0, day=DAY):
    return datetime.datetime.combine(day, datetime.time(hour, minute), tzinfo=BUSINESS_TZ)


class DueSetupAlertsTests(TestCase):
    def setUp(self):
        self.admin = UserFactory(role=User.Role.ADMIN)
        self.user = UserFactory(first_name="Ana", last_name="Lopez")

    def clock(self, when=None, user=None, **extra):
        return Clock.objects.create(
            user=user or self.user, clock_in=when or at(8), work_mode="office", **extra
        )

    def give_team(self, user, left_at=None):
        team = Team.objects.create(name=f"Équipe {user.pk}", manager=ManagerFactory())
        TeamMembership.objects.create(
            team=team, user=user, joined_at=DAY_30_BEFORE, left_at=left_at
        )

    def give_contract(self, user, start=DAY_30_BEFORE, end=None):
        WorkContract.objects.create(user=user, start_date=start, end_date=end, weekly_hours=35)

    def for_user(self, alerts, user_id):
        return [alert for alert in alerts if alert.user_id == user_id]

    def test_no_team_and_no_contract_tells_the_person_and_the_admins(self):
        self.clock()
        alerts = due_setup_alerts(at(10))

        self.assertEqual(len(alerts), 2)
        [person] = self.for_user(alerts, self.user.id)
        self.assertEqual(person.type, "missing_setup")
        self.assertEqual(
            person.payload, {"date": "16/12/2026", "missing": "sans équipe ni contrat"}
        )
        self.assertEqual(person.dedup_key, f"missing_setup:{self.user.id}:{DAY}")
        [admin] = self.for_user(alerts, self.admin.id)
        self.assertEqual(admin.type, "setup_needs_review")
        self.assertEqual(
            admin.payload,
            {
                "employee_name": "Ana Lopez",
                "date": "16/12/2026",
                "missing": "sans équipe ni contrat",
            },
        )
        self.assertEqual(
            admin.dedup_key, f"setup_needs_review:{self.user.id}:{DAY}:{self.admin.id}"
        )

    def test_only_the_contract_is_missing(self):
        self.give_team(self.user)
        self.clock()
        [person, _] = due_setup_alerts(at(10))
        self.assertEqual(person.payload["missing"], "sans contrat")

    def test_only_the_team_is_missing(self):
        self.give_contract(self.user)
        self.clock()
        [person, _] = due_setup_alerts(at(10))
        self.assertEqual(person.payload["missing"], "sans équipe")

    def test_a_fully_set_up_person_raises_nothing(self):
        self.give_team(self.user)
        self.give_contract(self.user)
        self.clock()
        self.assertEqual(due_setup_alerts(at(10)), [])

    def test_a_team_manager_counts_as_having_a_team(self):
        manager = ManagerFactory()
        Team.objects.create(name="Support", manager=manager)
        self.give_contract(manager)
        self.clock(user=manager)
        self.assertEqual(due_setup_alerts(at(10)), [])

    def test_an_ended_contract_counts_as_no_contract(self):
        self.give_team(self.user)
        self.give_contract(self.user, end=DAY - ONE_DAY)
        self.clock()
        [person, _] = due_setup_alerts(at(10))
        self.assertEqual(person.payload["missing"], "sans contrat")

    def test_a_contract_not_started_yet_counts_as_no_contract(self):
        self.give_team(self.user)
        self.give_contract(self.user, start=DAY + ONE_DAY)
        self.clock()
        [person, _] = due_setup_alerts(at(10))
        self.assertEqual(person.payload["missing"], "sans contrat")

    def test_a_former_team_member_counts_as_no_team(self):
        self.give_team(self.user, left_at=DAY - ONE_DAY)
        self.give_contract(self.user)
        self.clock()
        [person, _] = due_setup_alerts(at(10))
        self.assertEqual(person.payload["missing"], "sans équipe")

    def test_nobody_clocked_today_means_no_alert(self):
        self.clock(at(8, day=DAY - ONE_DAY))
        self.assertEqual(due_setup_alerts(at(10)), [])

    def test_a_clock_in_the_future_is_ignored(self):
        self.clock(at(20))
        self.assertEqual(due_setup_alerts(at(10)), [])

    def test_inactive_people_and_superseded_clocks_are_ignored(self):
        self.clock(user=UserFactory(is_active=False))
        self.clock(status=Clock.Status.SUPERSEDED)
        self.assertEqual(due_setup_alerts(at(10)), [])

    def test_a_closed_clock_still_counts(self):
        self.clock(at(8), clock_out=at(9))
        self.assertEqual(len(due_setup_alerts(at(18))), 2)

    def test_several_clocks_in_a_day_raise_one_alert(self):
        self.clock(at(8), clock_out=at(9))
        self.clock(at(13))
        self.assertEqual(len(due_setup_alerts(at(18))), 2)

    def test_inactive_admins_are_not_told(self):
        UserFactory(role=User.Role.ADMIN, is_active=False)
        self.clock()
        told = {alert.user_id for alert in due_setup_alerts(at(10))}
        self.assertEqual(told, {self.user.id, self.admin.id})

    def test_an_admin_in_this_state_is_told_once(self):
        self.clock(user=self.admin)
        alerts = due_setup_alerts(at(10))
        self.assertEqual([(a.user_id, a.type) for a in alerts], [(self.admin.id, "missing_setup")])

    def test_the_person_is_told_even_without_any_admin(self):
        User.objects.filter(role=User.Role.ADMIN).update(is_active=False)
        self.clock()
        [person] = due_setup_alerts(at(10))
        self.assertEqual(person.user_id, self.user.id)

    def test_every_message_can_be_written(self):
        self.clock()
        for alert in due_setup_alerts(at(10)):
            _, body = render_message(alert.type, alert.payload)
            self.assertIn("sans équipe ni contrat", body)


class SendAlertsCommandTests(TestCase):
    def test_the_command_sends_each_alert_once(self):
        admin = UserFactory(role=User.Role.ADMIN)
        user = UserFactory()
        Clock.objects.create(user=user, clock_in=at(8), work_mode="office")

        for _ in range(2):  # a second run must not send anything again
            call_command("send_alerts", at=at(10), stdout=StringIO())

        mine = Notification.objects.get(user=user, type="missing_setup")
        self.assertEqual(mine.channels, ["in_app"])
        self.assertEqual(
            Notification.objects.filter(user=admin, type="setup_needs_review").count(), 1
        )
