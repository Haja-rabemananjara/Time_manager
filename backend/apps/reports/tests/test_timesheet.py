import datetime

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.absences.models import Absence
from apps.audit.models import AuditLog
from apps.clocks.models import Clock
from apps.clocks.selectors import LOCAL_TZ
from apps.reports import timesheet
from apps.schedules.models import Schedule
from apps.teams.models import Team, TeamMembership
from apps.users.models import WorkContract
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/reports/timesheet/"
# January 2026: 31 days, from a Thursday.
MONTH = datetime.date(2026, 1, 1)


@pytest.fixture(autouse=True)
def fast_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def people():
    manager, member = ManagerFactory(), UserFactory(first_name="Awa", last_name="Diallo")
    team = Team.objects.create(name="Support", manager=manager)
    TeamMembership.objects.create(team=team, user=member, joined_at=MONTH)
    return {
        "admin": AdminFactory(),
        "manager": manager,
        "member": member,
        "other": ManagerFactory(),
    }


def january(day, hour, minute=0):
    return datetime.datetime(2026, 1, day, hour, minute, tzinfo=LOCAL_TZ)


def clock(user, day, start, end, **extra):
    return Clock.objects.create(
        user=user,
        clock_in=january(day, start),
        clock_out=january(day, end) if end else None,
        work_mode="office",
        **extra,
    )


def absence(user, first, last, type):
    return Absence.objects.create(
        user=user,
        created_by=user,
        type=type,
        start_date=datetime.date(2026, 1, first),
        end_date=datetime.date(2026, 1, last),
    )


def sheet_of(user, *, show_sensitive=True):
    return timesheet.build(user, MONTH, show_sensitive=show_sensitive)


def line(sheet, day):
    return sheet["days"][day - 1]


def get(viewer, **params):
    client = APIClient()
    client.force_authenticate(viewer)
    return client.get(URL, {"month": "2026-01", **params})


class TestFigures:
    def test_every_day_of_the_month_has_its_line(self, people):
        sheet = sheet_of(people["member"])
        assert len(sheet["days"]) == 31
        assert line(sheet, 1)["note"] == "Jour férié (Jour de l'an)"
        assert line(sheet, 3)["note"] == "Week-end"
        assert line(sheet, 5)["note"] == ""

    def test_a_day_shows_its_first_arrival_last_departure_and_hours(self, people):
        member = people["member"]
        clock(member, 5, 9, 12)
        clock(member, 5, 13, 18)
        day = line(sheet_of(member), 5)
        assert (day["arrival"], day["departure"]) == (january(5, 9), january(5, 18))
        assert (day["hours"], day["note"]) == (8.0, "")

    def test_the_totals_follow_the_contract_and_the_absences(self, people):
        member = people["member"]
        WorkContract.objects.create(user=member, weekly_hours=35, start_date=MONTH)
        clock(member, 5, 9, 17)
        absence(member, 9, 12, "paid_leave")  # Friday to Monday: two working days
        sheet = sheet_of(member)
        # 21 working days in January 2026 without New Year's Day, minus the two days off.
        assert (sheet["due_hours"], sheet["gap_hours"]) == (133.0, -125.0)
        assert (sheet["total_hours"], sheet["worked_days"], sheet["absence_days"]) == (8.0, 1, 2)
        assert line(sheet, 12)["note"] == "Congés payés"

    def test_a_public_holiday_inside_a_leave_is_not_a_day_of_absence(self, people):
        absence(people["member"], 1, 2, "paid_leave")
        sheet = sheet_of(people["member"])
        assert sheet["absence_days"] == 1
        assert line(sheet, 1)["note"] == "Jour férié (Jour de l'an)"
        assert line(sheet, 2)["note"] == "Congés payés"
        
    def test_the_gap_is_the_printed_subtraction(self):
        # 141h28 minus 140h00: the reports round it to 1.5 h, a reader expects 1h28.
        assert timesheet._clock(timesheet._gap(141.47, 140.0), signed=True) == "+1h28"
        assert timesheet._clock(timesheet._gap(143.19, 147.0), signed=True) == "-3h49"
        assert timesheet._gap(148.77, None) is None

    def test_a_departure_never_clocked_is_flagged_and_counts_nothing(self, people):
        member = people["member"]
        clock(member, 5, 9, None, status=Clock.Status.INCOMPLETE)
        day = line(sheet_of(member), 5)
        assert (day["note"], day["hours"]) == ("Départ à régulariser", 0.0)
        assert (day["arrival"], day["departure"]) == (january(5, 9), None)

    def test_a_day_off_of_the_planning_gives_no_reason(self, people):
        member = people["member"]
        Schedule.objects.create(
            user=member,
            created_by=member,
            date=datetime.date(2026, 1, 6),
            planned_start="09:00",
            planned_end="17:00",
            type=Schedule.Type.SICK,
        )
        assert line(sheet_of(member), 6)["note"] == "Absence"

    @pytest.mark.parametrize("kind", ["sick", "family"])
    def test_a_sensitive_reason_is_hidden_on_demand(self, people, kind):
        record = absence(people["member"], 6, 6, kind)
        shown = line(sheet_of(people["member"]), 6)["note"]
        hidden = line(sheet_of(people["member"], show_sensitive=False), 6)["note"]
        assert (shown, hidden) == (record.get_type_display(), "Absence")


class TestDocument:
    def pages(self, sheet):
        return timesheet.to_pdf(sheet).count(b"/Type /Page\n")

    def test_a_long_month_fits_on_one_page(self, people):
        member = people["member"]
        WorkContract.objects.create(
            user=member, weekly_hours=39, start_date=MONTH, end_date=datetime.date(2026, 1, 15)
        )
        WorkContract.objects.create(
            user=member, weekly_hours=35, start_date=datetime.date(2026, 1, 16)
        )
        for day in range(1, 32):
            clock(member, day, 9, 17)
        assert self.pages(sheet_of(member)) == 1

    def test_no_contract_and_a_name_with_markup_still_print(self, people):
        member = people["member"]
        member.first_name, member.last_name = "<b>", "& Co"
        assert self.pages(sheet_of(member)) == 1

    def test_the_month_is_written_in_french(self):
        assert timesheet.month_label(datetime.date(2026, 8, 1)) == "août 2026"
        assert timesheet.month_end(datetime.date(2028, 2, 1)) == datetime.date(2028, 2, 29)


class TestAccess:
    def test_an_employee_downloads_their_own_without_any_audit_line(self, people):
        response = get(people["member"])
        assert response.status_code == 200
        assert response["Content-Type"] == "application/pdf"
        assert 'filename="releve-heures-2026-01.pdf"' in response["Content-Disposition"]
        assert response.content.startswith(b"%PDF")
        assert not AuditLog.objects.exists()

    @pytest.mark.parametrize(
        ("who", "expected"), [("manager", 200), ("admin", 200), ("other", 403)]
    )
    def test_who_reads_the_statement_of_someone_else(self, people, who, expected):
        assert get(people[who], user=people["member"].pk).status_code == expected

    @pytest.mark.parametrize(
        ("who", "sensitive"), [("member", True), ("manager", False), ("admin", True)]
    )
    def test_only_the_manager_does_not_see_the_reason(self, people, monkeypatch, who, sensitive):
        asked = []
        build = timesheet.build

        def spy(user, month, *, show_sensitive):
            asked.append(show_sensitive)
            return build(user, month, show_sensitive=show_sensitive)

        monkeypatch.setattr(timesheet, "build", spy)
        get(people[who], user=people["member"].pk)
        assert asked == [sensitive]

    def test_reading_someone_else_is_in_the_audit_log(self, people):
        get(people["manager"], user=people["member"].pk)
        entry = AuditLog.objects.get()
        assert (entry.actor, entry.entity_id) == (people["manager"], people["member"].pk)
        assert entry.details == {
            "format": "pdf",
            "scope": "user",
            "from": "2026-01-01",
            "to": "2026-01-31",
        }

    def test_the_month_must_be_over(self, people):
        response = get(people["member"], month=f"{timezone.localdate():%Y-%m}")
        assert response.status_code == 400
        assert "une fois le mois terminé" in response.data["error"]["message"]

    @pytest.mark.parametrize("month", ["", "janvier", "2026-13"])
    def test_a_month_that_makes_no_sense_is_refused(self, people, month):
        assert get(people["member"], month=month).status_code == 400
