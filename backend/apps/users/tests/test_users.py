# pyright: reportAttributeAccessIssue=false, reportIncompatibleVariableOverride=false, reportPrivateImportUsage=false

import datetime

from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken

from apps.audit.models import AuditLog
from apps.clocks.models import Clock
from apps.notifications.models import Notification
from apps.system.models import SystemSettings
from apps.teams.models import Team, TeamMembership
from apps.users.models import User, UserPreferences

URL = "/api/v1/users/"
ME = "/api/v1/users/me/"
PASSWORD = "Un-mot-de-passe-solide-42"


def make_user(email, role=User.Role.EMPLOYEE, **extra):
    return User.objects.create_user(
        email,
        PASSWORD,
        first_name="Test",
        last_name=email.split("@")[0],
        role=role,
        **extra,
    )


def detail(user):
    return f"{URL}{user.id}/"


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class UserApiTestCase(APITestCase):
    def setUp(self):
        self.admin = make_user("admin@primebank.test", User.Role.ADMIN)
        self.manager = make_user("manager@primebank.test", User.Role.MANAGER)
        self.member = make_user("member@primebank.test")
        self.outsider = make_user("outsider@primebank.test")
        self.inactive = make_user("inactive@primebank.test", is_active=False)
        team = Team.objects.create(name="Support", manager=self.manager)
        today = datetime.date.today()
        TeamMembership.objects.create(team=team, user=self.member, joined_at=today)
        TeamMembership.objects.create(team=team, user=self.inactive, joined_at=today)

    def emails(self, response):
        return {row["email"] for row in response.data["results"]}


class ListTests(UserApiTestCase):
    def test_anonymous_gets_401(self):
        self.assertEqual(self.client.get(URL).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_employee_sees_only_self(self):
        self.client.force_authenticate(self.member)
        response = self.client.get(URL)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self.emails(response), {self.member.email})

    def test_manager_sees_self_and_active_team_members(self):
        self.client.force_authenticate(self.manager)
        response = self.client.get(URL)
        self.assertEqual(self.emails(response), {self.manager.email, self.member.email})

    def test_admin_sees_everyone(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get(URL)
        self.assertEqual(response.data["count"], 5)

    def test_member_of_two_teams_is_listed_once(self):
        second = Team.objects.create(name="Support nuit", manager=self.manager)
        TeamMembership.objects.create(
            team=second, user=self.member, joined_at=datetime.date.today()
        )
        self.client.force_authenticate(self.manager)
        response = self.client.get(URL)
        emails = [row["email"] for row in response.data["results"]]
        self.assertEqual(emails.count(self.member.email), 1)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual(response.data["counts"]["total"], 2)

    def test_password_is_never_returned(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get(detail(self.member))
        self.assertNotIn("password", response.data)


class FilterTests(UserApiTestCase):
    """Search, role filter and counters must describe the whole visible set."""

    def setUp(self):
        super().setUp()
        self.client.force_authenticate(self.admin)

    def test_search_matches_name_or_email(self):
        response = self.client.get(URL, {"search": "outsider"})
        self.assertEqual(self.emails(response), {self.outsider.email})

    def test_role_filter_keeps_only_that_role(self):
        response = self.client.get(URL, {"role": User.Role.MANAGER})
        self.assertEqual(self.emails(response), {self.manager.email})

    def test_unknown_role_is_refused(self):
        response = self.client.get(URL, {"role": "chef"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_counts_cover_the_whole_set_not_the_page(self):
        response = self.client.get(URL, {"page_size": 2})
        self.assertEqual(len(response.data["results"]), 2)
        counts = response.data["counts"]
        self.assertEqual(counts["total"], 5)
        self.assertEqual(counts["active"], 4)
        self.assertEqual(counts["inactive"], 1)
        self.assertEqual(counts["by_role"], {"admin": 1, "manager": 1, "employee": 3})

    def test_totals_follow_the_role_filter(self):
        response = self.client.get(URL, {"role": User.Role.EMPLOYEE})
        self.assertEqual(response.data["counts"]["total"], 3)

    def test_role_counts_ignore_the_role_filter(self):
        response = self.client.get(URL, {"role": User.Role.EMPLOYEE})
        self.assertEqual(
            response.data["counts"]["by_role"],
            {"admin": 1, "manager": 1, "employee": 3},
        )

    def test_role_counts_follow_the_search(self):
        response = self.client.get(URL, {"search": "manager"})
        self.assertEqual(
            response.data["counts"]["by_role"],
            {"admin": 0, "manager": 1, "employee": 0},
        )

    def test_paging_never_shows_the_same_row_twice(self):
        first = self.client.get(URL, {"page_size": 2, "page": 1})
        second = self.client.get(URL, {"page_size": 2, "page": 2})
        self.assertTrue(self.emails(first).isdisjoint(self.emails(second)))

    def test_ordering_can_be_reversed(self):
        ascending = self.client.get(URL, {"ordering": "last_name"})
        descending = self.client.get(URL, {"ordering": "-last_name"})
        self.assertEqual(
            [row["email"] for row in ascending.data["results"]],
            [row["email"] for row in descending.data["results"]][::-1],
        )


class CreateTests(UserApiTestCase):
    payload = {
        "email": "New.User@primebank.test",
        "first_name": "New",
        "last_name": "User",
    }

    def test_employee_gets_403(self):
        self.client.force_authenticate(self.member)
        response = self.client.post(URL, self.payload)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_manager_creates_employee_and_invitation(self):
        self.client.force_authenticate(self.manager)
        response = self.client.post(URL, self.payload)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertNotIn("password", response.data)
        user = User.objects.get(email="new.user@primebank.test")
        self.assertEqual(user.role, User.Role.EMPLOYEE)
        self.assertTrue(user.has_usable_password())
        self.assertTrue(hasattr(user, "preferences"))
        notification = Notification.objects.get(user=user)
        self.assertEqual(notification.type, Notification.Type.ACCOUNT_CREATED)
        self.assertTrue(notification.payload["password_generated"])
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditLog.Action.USER_CREATED,
                entity_id=user.id,
                actor=self.manager,
            ).exists()
        )

    def test_manager_cannot_create_manager(self):
        self.client.force_authenticate(self.manager)
        response = self.client.post(URL, {**self.payload, "role": "manager"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_creates_manager_with_password(self):
        self.client.force_authenticate(self.admin)
        response = self.client.post(URL, {**self.payload, "role": "manager", "password": PASSWORD})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(pk=response.data["id"])
        self.assertTrue(user.check_password(PASSWORD))
        self.assertFalse(Notification.objects.get(user=user).payload["password_generated"])

    def test_weak_password_is_rejected(self):
        self.client.force_authenticate(self.admin)
        response = self.client.post(URL, {**self.payload, "password": "123"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_duplicate_email_is_rejected_whatever_the_case(self):
        self.client.force_authenticate(self.admin)
        response = self.client.post(URL, {**self.payload, "email": "MEMBER@primebank.test"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class UpdateTests(UserApiTestCase):
    def test_employee_updates_self(self):
        self.client.force_authenticate(self.member)
        response = self.client.patch(detail(self.member), {"phone": "0601020304"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["phone"], "0601020304")

    def test_employee_cannot_reach_someone_else(self):
        self.client.force_authenticate(self.member)
        response = self.client.patch(detail(self.outsider), {"phone": "0601020304"})
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_employee_cannot_change_own_role(self):
        self.client.force_authenticate(self.member)
        response = self.client.patch(detail(self.member), {"role": "admin"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.member.refresh_from_db()
        self.assertEqual(self.member.role, User.Role.EMPLOYEE)

    def test_manager_updates_team_member(self):
        self.client.force_authenticate(self.manager)
        response = self.client.patch(detail(self.member), {"pole": "it"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["pole"], "it")

    def test_manager_cannot_reach_outsider(self):
        self.client.force_authenticate(self.manager)
        response = self.client.patch(detail(self.outsider), {"pole": "it"})
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_admin_changes_role_and_it_is_audited(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(detail(self.member), {"role": "manager"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditLog.Action.ROLE_CHANGED, entity_id=self.member.id
            ).exists()
        )

    def test_admin_changes_the_email_used_to_sign_in(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(detail(self.member), {"email": "New.Name@PrimeBank.test"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["email"], "new.name@primebank.test")

        self.client.force_authenticate(None)
        login = {"email": "new.name@primebank.test", "password": PASSWORD}
        response = self.client.post("/api/v1/auth/login", login, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_an_email_already_used_is_refused(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(detail(self.member), {"email": "OUTSIDER@primebank.test"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Un compte existe déjà avec cet email.", str(response.data))

    def test_an_invalid_email_is_refused(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(detail(self.member), {"email": "not-an-email"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_only_an_admin_changes_an_email(self):
        for actor in (self.member, self.manager):
            with self.subTest(actor=actor.role):
                self.client.force_authenticate(actor)
                response = self.client.patch(detail(self.member), {"email": "me@primebank.test"})
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.member.refresh_from_db()
        self.assertEqual(self.member.email, "member@primebank.test")

    def test_a_manager_may_send_the_same_email_back(self):
        self.client.force_authenticate(self.manager)
        body = {"email": "Member@primebank.test", "pole": "it"}
        response = self.client.patch(detail(self.member), body)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["email"], "member@primebank.test")

    def test_put_is_not_allowed(self):
        self.client.force_authenticate(self.admin)
        response = self.client.put(detail(self.member), {})
        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_admin_cannot_change_own_role(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(detail(self.admin), {"role": "employee"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_team_leader_cannot_become_employee(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(detail(self.manager), {"role": "employee"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class DeactivateTests(UserApiTestCase):
    def test_manager_gets_403(self):
        self.client.force_authenticate(self.manager)
        response = self.client.delete(detail(self.member))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_deactivates_without_deleting(self):
        self.client.force_authenticate(self.admin)
        response = self.client.delete(detail(self.member))
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.member.refresh_from_db()
        self.assertFalse(self.member.is_active)
        self.assertEqual(self.member.email, "member@primebank.test")

    def test_admin_reactivates(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(detail(self.inactive), {"is_active": True})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.inactive.refresh_from_db()
        self.assertTrue(self.inactive.is_active)


class MeTests(UserApiTestCase):
    def test_anonymous_gets_401(self):
        self.assertEqual(self.client.get(ME).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_get_me(self):
        self.client.force_authenticate(self.member)
        response = self.client.get(ME)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["email"], self.member.email)

    def test_patch_me_ignores_role(self):
        self.client.force_authenticate(self.member)
        response = self.client.patch(ME, {"first_name": "Nouveau", "role": "admin"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["first_name"], "Nouveau")
        self.assertEqual(response.data["role"], "employee")

    def test_delete_me_deactivates_and_keeps_clocks(self):
        Clock.objects.create(user=self.member, work_mode="remote")
        token = AccessToken.for_user(self.member)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(self.client.get(ME).status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.delete(ME).status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.client.get(ME).status_code, status.HTTP_401_UNAUTHORIZED)
        self.member.refresh_from_db()
        self.assertFalse(self.member.is_active)
        self.assertEqual(self.member.clocks.count(), 1)


PREFS = "/api/v1/users/me/preferences/"


class PreferencesTests(UserApiTestCase):
    def test_anonymous_gets_401(self):
        self.assertEqual(self.client.get(PREFS).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_defaults_are_created_on_first_read(self):
        self.client.force_authenticate(self.member)
        response = self.client.get(PREFS)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "theme": "system",
                "font_scale": 100,
                "reduce_motion": False,
                "language": "fr",
                "wallpaper": "none",
                "has_wallpaper_image": False,
                "reminders_enabled": True,
                "first_clock_in_reminder_min": None,
                "second_clock_in_reminder_min": None,
                "clock_out_reminder_min": None,
                "reminder_defaults": {"first": 30, "second": 15, "clock_out": 15},
                "channel_email": True,
            },
        )
        self.assertTrue(UserPreferences.objects.filter(user=self.member).exists())

    def test_patch_changes_only_my_preferences(self):
        UserPreferences.objects.create(user=self.manager)
        self.client.force_authenticate(self.member)
        response = self.client.patch(PREFS, {"theme": "dark", "font_scale": 115})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["theme"], "dark")
        self.assertEqual(response.data["font_scale"], 115)
        self.member.preferences.refresh_from_db()
        self.assertEqual(self.member.preferences.theme, "dark")
        self.assertEqual(UserPreferences.objects.get(user=self.manager).theme, "system")

    def test_saves_every_text_size_offered(self):
        self.client.force_authenticate(self.member)
        for scale in (90, 100, 115, 130):
            with self.subTest(scale=scale):
                response = self.client.patch(PREFS, {"font_scale": scale})
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.member.preferences.refresh_from_db()
                self.assertEqual(self.member.preferences.font_scale, scale)

    def test_saves_the_language(self):
        self.client.force_authenticate(self.member)
        response = self.client.patch(PREFS, {"language": "en"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["language"], "en")
        self.member.preferences.refresh_from_db()
        self.assertEqual(self.member.preferences.language, "en")

    def test_rejects_an_unknown_language(self):
        self.client.force_authenticate(self.member)
        response = self.client.patch(PREFS, {"language": "de"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_rejects_unknown_values(self):
        UserPreferences.objects.create(user=self.member)
        self.client.force_authenticate(self.member)
        response = self.client.patch(PREFS, {"theme": "pink", "font_scale": 300})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["code"], "invalid")
        self.assertEqual(self.member.preferences.theme, "system")

    def test_picks_a_wallpaper_from_the_catalogue(self):
        self.client.force_authenticate(self.member)
        response = self.client.patch(PREFS, {"wallpaper": "forest"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["wallpaper"], "forest")

    def test_rejects_a_wallpaper_outside_the_catalogue(self):
        self.client.force_authenticate(self.member)
        response = self.client.patch(PREFS, {"wallpaper": "../secret.png"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class ReminderPreferencesTests(UserApiTestCase):
    def setUp(self):
        super().setUp()
        self.client.force_authenticate(self.member)

    def patch(self, **changes):
        return self.client.patch(PREFS, changes, format="json")

    def test_sets_my_own_delays_and_turns_e_mails_off(self):
        response = self.patch(
            first_clock_in_reminder_min=45,
            second_clock_in_reminder_min=10,
            clock_out_reminder_min=20,
            channel_email=False,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["first_clock_in_reminder_min"], 45)
        self.assertFalse(UserPreferences.objects.get(user=self.member).channel_email)

    def test_back_to_the_company_delay_with_null(self):
        self.patch(first_clock_in_reminder_min=45)
        response = self.patch(first_clock_in_reminder_min=None)
        self.assertIsNone(response.data["first_clock_in_reminder_min"])

    def test_turns_reminders_off(self):
        response = self.patch(reminders_enabled=False)
        self.assertFalse(response.data["reminders_enabled"])

    def test_the_second_reminder_must_come_after_the_first(self):
        response = self.patch(first_clock_in_reminder_min=20, second_clock_in_reminder_min=20)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["error"]["message"],
            "Le second rappel doit arriver plus près du début que le premier.",
        )

    def test_the_rule_also_holds_against_the_company_delays(self):
        # Company: 30 then 15. A first reminder 10 min before would come after the second.
        response = self.patch(first_clock_in_reminder_min=10)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.patch(second_clock_in_reminder_min=5)
        self.assertEqual(self.patch(first_clock_in_reminder_min=10).status_code, 200)

    def test_delays_stay_between_1_minute_and_4_hours(self):
        for value in (0, 241):
            response = self.patch(clock_out_reminder_min=value)
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_shows_the_company_delays_in_use(self):
        settings = SystemSettings.load()
        settings.default_first_reminder_min = 40
        settings.save()
        self.assertEqual(self.client.get(PREFS).data["reminder_defaults"]["first"], 40)
