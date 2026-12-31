# pyright: reportAttributeAccessIssue=false

from decimal import Decimal
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.teams.models import Team, TeamMembership
from apps.users.models import User, WorkContract
from apps.users.tests.factories import UserFactory

HEADER = "email;first_name;last_name"


def csv_file(text, encoding="utf-8"):
    return SimpleUploadedFile("salaries.csv", text.encode(encoding), content_type="text/csv")


class ImportCsvTestCase(APITestCase):
    def setUp(self):
        self.url = reverse("user-import-csv")
        self.admin = UserFactory(role=User.Role.ADMIN)
        self.client.force_authenticate(self.admin)

    def post(self, text, **kwargs):
        return self.client.post(self.url, {"file": csv_file(text, **kwargs)}, format="multipart")

    def error_for(self, response, line):
        return [e for e in response.data["errors"] if e["line"] == line]


class ImportPermissionTests(ImportCsvTestCase):
    def test_anonymous_gets_401(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.post(f"{HEADER}\na@x.fr;A;B").status_code, 401)

    def test_employee_gets_403(self):
        self.client.force_authenticate(UserFactory(role=User.Role.EMPLOYEE))
        self.assertEqual(self.post(f"{HEADER}\na@x.fr;A;B").status_code, 403)

    def test_manager_gets_403(self):
        self.client.force_authenticate(UserFactory(role=User.Role.MANAGER))
        response = self.post(f"{HEADER}\na@x.fr;A;B")
        self.assertEqual(response.status_code, 403)
        self.assertFalse(User.objects.filter(email="a@x.fr").exists())


class ImportRowsTests(ImportCsvTestCase):
    def test_valid_rows_are_created_as_employees(self):
        response = self.post(f"{HEADER}\nalice@x.fr;Alice;Martin\nbob@x.fr;Bob;Durand")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {"created": 2, "errors": []})
        self.assertEqual(User.objects.get(email="alice@x.fr").role, User.Role.EMPLOYEE)

    def test_one_bad_row_does_not_block_the_others(self):
        response = self.post(f"{HEADER}\nok@x.fr;Ok;Un\npas-un-email;Mal;Deux\nok2@x.fr;Ok;Trois")
        self.assertEqual(response.data["created"], 2)
        self.assertEqual(len(response.data["errors"]), 1)
        self.assertEqual(response.data["errors"][0]["line"], 3)
        self.assertEqual(response.data["errors"][0]["field"], "email")

    def test_a_wrong_phone_is_reported(self):
        response = self.post("email;first_name;last_name;phone\na@x.fr;A;B;601020304")
        self.assertEqual(self.error_for(response, 2)[0]["field"], "phone")
        
    def test_email_repeated_in_the_file_is_reported(self):
        response = self.post(f"{HEADER}\na@x.fr;A;Un\nA@x.fr;A;Deux")
        self.assertEqual(response.data["created"], 1)
        self.assertEqual(self.error_for(response, 3)[0]["field"], "email")

    def test_existing_account_is_reported_not_overwritten(self):
        UserFactory(email="old@x.fr", first_name="Ancien")
        response = self.post(f"{HEADER}\nold@x.fr;Nouveau;Nom")
        self.assertEqual(response.data["created"], 0)
        self.assertEqual(self.error_for(response, 2)[0]["field"], "email")
        self.assertEqual(User.objects.get(email="old@x.fr").first_name, "Ancien")
        self.assertEqual(
            self.error_for(response, 2)[0]["message"], "Un compte existe déjà avec cet email."
        )

    def test_importing_twice_creates_no_duplicate(self):
        self.post(f"{HEADER}\na@x.fr;A;B")
        response = self.post(f"{HEADER}\na@x.fr;A;B")
        self.assertEqual(response.data["created"], 0)
        self.assertEqual(User.objects.filter(email="a@x.fr").count(), 1)

    def test_all_errors_of_a_row_are_reported_together(self):
        response = self.post(f"{HEADER};team;weekly_hours\nmauvais;A;B;Inconnue;abc")
        fields = {error["field"] for error in response.data["errors"]}
        self.assertEqual(fields, {"email", "team", "weekly_hours"})

    def test_empty_lines_keep_the_excel_numbering(self):
        response = self.post(f"{HEADER}\na@x.fr;A;B\n\n\nmauvais;C;D")
        self.assertEqual(self.error_for(response, 5)[0]["field"], "email")

    def test_row_with_too_many_columns_is_reported(self):
        response = self.post(f"{HEADER}\na@x.fr;A;B;en trop")
        self.assertEqual(response.data["created"], 0)
        self.assertIsNone(response.data["errors"][0]["field"])

    def test_comma_separator_and_excel_bom_are_accepted(self):
        response = self.post("email,first_name,last_name\na@x.fr,A,B", encoding="utf-8-sig")
        self.assertEqual(response.data["created"], 1)

    def test_pole_column_is_validated(self):
        response = self.post(f"{HEADER};pole\na@x.fr;A;B;it\nb@x.fr;C;D;cuisine")
        self.assertEqual(response.data["created"], 1)
        self.assertEqual(User.objects.get(email="a@x.fr").pole, "it")
        self.assertEqual(self.error_for(response, 3)[0]["field"], "pole")


class ImportTeamAndContractTests(ImportCsvTestCase):
    def setUp(self):
        super().setUp()
        self.team = Team.objects.create(name="Support", manager=UserFactory(role="manager"))

    def test_team_and_hours_are_applied(self):
        response = self.post(f"{HEADER};team;weekly_hours\na@x.fr;A;B;support;37,5")
        self.assertEqual(response.data["created"], 1)
        user = User.objects.get(email="a@x.fr")
        self.assertTrue(
            TeamMembership.objects.filter(team=self.team, user=user, left_at__isnull=True).exists()
        )
        self.assertEqual(WorkContract.objects.get(user=user).weekly_hours, Decimal("37.5"))

    def test_unknown_team_rejects_the_row(self):
        response = self.post(f"{HEADER};team\na@x.fr;A;B;Inconnue")
        self.assertEqual(response.data["created"], 0)
        self.assertEqual(self.error_for(response, 2)[0]["field"], "team")
        self.assertFalse(User.objects.filter(email="a@x.fr").exists())

    def test_hours_out_of_range_reject_the_row(self):
        response = self.post(f"{HEADER};weekly_hours\na@x.fr;A;B;60")
        self.assertEqual(response.data["created"], 0)
        self.assertEqual(self.error_for(response, 2)[0]["field"], "weekly_hours")

    def test_database_conflict_leaves_no_half_created_row(self):
        with patch("apps.users.import_services.services.create_user", side_effect=IntegrityError):
            response = self.post(f"{HEADER}\na@x.fr;A;B")
        self.assertEqual(response.data["created"], 0)
        self.assertIn("Conflit", response.data["errors"][0]["message"])


class ImportFileRejectedTests(ImportCsvTestCase):
    def assertRejected(self, response):
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(User.objects.filter(role=User.Role.EMPLOYEE).count(), 0)

    def test_missing_file(self):
        self.assertEqual(self.client.post(self.url, {}, format="multipart").status_code, 400)

    def test_empty_file(self):
        self.assertRejected(self.post(""))

    def test_file_with_only_the_excel_bom(self):
        self.assertRejected(self.post("", encoding="utf-8-sig"))

    def test_field_larger_than_the_csv_limit(self):
        self.assertRejected(self.post(f"{HEADER}\na@x.fr;{'x' * 200_000};B"))

    def test_missing_required_column(self):
        self.assertRejected(self.post("email;first_name\na@x.fr;A"))

    def test_role_column_is_refused(self):
        self.assertRejected(self.post(f"{HEADER};role\na@x.fr;A;B;admin"))

    def test_password_column_is_refused(self):
        self.assertRejected(self.post(f"{HEADER};password\na@x.fr;A;B;Secret123!"))

    def test_duplicated_column(self):
        self.assertRejected(self.post("email;email;first_name;last_name\na@x.fr;a@x.fr;A;B"))

    def test_not_utf8(self):
        self.assertRejected(self.post(f"{HEADER}\na@x.fr;Zoé;B", encoding="latin-1"))

    def test_file_too_big(self):
        self.assertRejected(self.post(HEADER + "\n" + "x" * (1024 * 1024 + 1)))

    def test_too_many_rows(self):
        rows = "\n".join(f"u{i}@x.fr;A;B" for i in range(3001))
        self.assertRejected(self.post(f"{HEADER}\n{rows}"))
