"""What an anonymized account leaves behind, and what is legally kept."""

from datetime import date, time, timedelta
from io import StringIO

import pytest
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.absences.models import Absence, LeaveRequest
from apps.authentication.models import Session
from apps.clocks.models import Clock
from apps.corrections.models import CorrectionRequest
from apps.feedback.models import Feedback
from apps.notifications.models import Notification
from apps.notifications.services import notify
from apps.schedules.models import Schedule
from apps.system.models import SystemSettings
from apps.users.models import WorkContract
from apps.users.services import anonymize_expired_users
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory

pytestmark = pytest.mark.django_db

DAY = date(2020, 3, 2)


@pytest.fixture
def former():
    """Someone who left six years ago, with a bit of everything on file."""
    user = UserFactory(first_name="Karim", last_name="Benali", is_active=False)
    user.deactivated_at = timezone.now() - timedelta(days=6 * 365)
    user.save()
    admin = AdminFactory()
    start = timezone.now() - timedelta(days=7 * 365)
    clock = Clock.objects.create(
        user=user,
        clock_in=start,
        clock_out=start + timedelta(hours=8),
        work_mode="office",
        client_ip="10.0.0.7",
        justification="Rendez-vous à l'hôpital",
    )
    CorrectionRequest.objects.create(
        requester=user,
        original_clock=clock,
        proposed_clock_in=start,
        proposed_clock_out=start + timedelta(hours=9),
        reason="Rendez-vous à l'hôpital",
        decision_comment="Bon rétablissement Karim",
    )
    WorkContract.objects.create(user=user, weekly_hours=35, start_date=DAY)
    for kind in ("sick", "paid_leave"):
        Absence.objects.create(user=user, created_by=admin, type=kind, start_date=DAY, end_date=DAY)
    LeaveRequest.objects.create(
        requester=user,
        reviewer=admin,
        type="family",
        start_date=DAY,
        end_date=DAY,
        status="rejected",
        decided_at=start,
        decision_comment="Courage Karim",
    )
    Schedule.objects.create(
        user=user,
        created_by=admin,
        date=DAY,
        planned_start=time(9),
        planned_end=time(17),
        type=Schedule.Type.SICK,
    )
    Feedback.objects.create(author=user, category="idea", message="Un export")
    Session.objects.create(user=user, device="Chrome sur Windows")
    notify(user, Notification.Type.ROLE_CHANGED, {"role": "Manager"})
    return user


def test_the_hours_and_the_contract_are_kept(former):
    anonymize_expired_users()

    clock = former.clocks.get()
    assert clock.clock_out - clock.clock_in == timedelta(hours=8)
    assert former.contracts.count() == 1
    assert former.schedules.count() == 1
    assert former.absences.count() == 2


def test_nothing_kept_says_who_it_was_or_why(former):
    anonymize_expired_users()

    clock, correction = former.clocks.get(), former.correction_requests.get()
    assert (clock.client_ip, clock.justification) == (None, "")
    assert (correction.reason, correction.decision_comment) == ("", "")
    # The sick leave loses its reason, the paid leave has nothing to hide.
    assert set(former.absences.values_list("type", flat=True)) == {"other", "paid_leave"}
    leave = former.leave_requests.get()
    assert (leave.type, leave.decision_comment) == ("other", "")
    assert former.schedules.get().type == "leave"
    assert Feedback.objects.get().author is None
    assert not former.sessions.exists()
    assert not former.notifications.exists()


def test_the_others_keep_their_data(former):
    colleague = UserFactory()
    Absence.objects.create(
        user=colleague, created_by=colleague, type="sick", start_date=DAY, end_date=DAY
    )

    anonymize_expired_users()

    assert colleague.absences.get().type == "sick"


def test_old_notifications_that_name_people_are_deleted():
    manager = ManagerFactory()
    payload = {"employee_name": "Karim Benali", "date": "02/03/2020"}
    old, _ = notify(manager, Notification.Type.CORRECTION_SUBMITTED, payload)
    recent, _ = notify(manager, Notification.Type.CORRECTION_SUBMITTED, payload)
    Notification.objects.filter(pk=old.pk).update(
        created_at=timezone.now() - timedelta(days=6 * 365)
    )

    anonymize_expired_users()

    assert list(Notification.objects.all()) == [recent]


def test_a_dry_run_counts_and_changes_nothing(former):
    out = StringIO()

    call_command("anonymize_expired_users", "--dry-run", stdout=out)

    former.refresh_from_db()
    assert "1 compte(s) à anonymiser" in out.getvalue()
    assert former.last_name == "Benali"


@pytest.mark.parametrize("years", [0, 6])
def test_the_delay_stays_between_the_labour_code_and_the_cnil(years):
    settings = SystemSettings.load()
    settings.anonymize_after_years = years

    with pytest.raises(IntegrityError), transaction.atomic():
        settings.save()
