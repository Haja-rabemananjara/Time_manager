from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import (
    APIException,
    NotFound,
    PermissionDenied,
    ValidationError,
)

from apps.absences.models import Absence, LeaveRequest
from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.notifications.services import notify
from apps.teams import services as team_services
from apps.users.models import User
from core.holidays import leave_days

# Article L3141-17 of the Code du travail: 24 days in a row, four weeks.
MAX_PAID_LEAVE_DAYS = 24
PAID_TYPES = (Absence.Type.PAID_LEAVE, Absence.Type.RTT)


class AbsenceOverlapError(Exception):
    pass


def _check_overlap(absence):
    overlapping = Absence.objects.filter(
        user=absence.user,
        start_date__lte=absence.end_date,
        end_date__gte=absence.start_date,
    ).exclude(pk=absence.pk)
    if overlapping.exists():
        raise AbsenceOverlapError


def _audit(*, actor, absence, change):
    """What changed and when: the type (the reason) is never recorded."""
    record(
        actor=actor,
        action=AuditLog.Action.ABSENCE_CHANGED,
        entity_type="Absence",
        entity_id=absence.id,
        details={
            "user": str(absence.user_id),
            "change": change,
            "start_date": absence.start_date.isoformat(),
            "end_date": absence.end_date.isoformat(),
        },
    )


@transaction.atomic
def create_absence(*, actor, **fields):
    absence = Absence(created_by=actor, **fields)
    User.objects.select_for_update().get(pk=absence.user_id)
    _check_overlap(absence)
    absence.save()
    _audit(actor=actor, absence=absence, change="created")
    return absence


@transaction.atomic
def update_absence(*, absence, actor, **changes):
    for field, value in changes.items():
        setattr(absence, field, value)
    User.objects.select_for_update().get(pk=absence.user_id)
    _check_overlap(absence)
    absence.save()
    _audit(actor=actor, absence=absence, change="updated")
    return absence


@transaction.atomic
def delete_absence(*, absence, actor):
    _audit(actor=actor, absence=absence, change="deleted")
    absence.delete()


class LeaveConflict(APIException):
    status_code = 409
    default_detail = "Cette demande a déjà été traitée."
    default_code = "leave_conflict"


def _period(leave):
    """The dates as a person reads them, for one day or several."""
    start, end = (day.strftime("%d/%m/%Y") for day in (leave.start_date, leave.end_date))
    return f"le {start}" if start == end else f"du {start} au {end}"


def _tell_leave_deciders(leave):
    """The person's managers, or the admins when nobody manages them.

    The type of leave is left out: it can say something about family life.
    """
    requester = leave.requester
    deciders = list(team_services.managers_of(requester.pk))
    if not deciders:
        deciders = User.objects.filter(role=User.Role.ADMIN, is_active=True).exclude(
            pk=requester.pk
        )
    for decider in deciders:
        notify(
            decider,
            "leave_requested",
            {
                "employee_name": f"{requester.first_name} {requester.last_name}".strip(),
                "period": _period(leave),
            },
            dedup_key=f"leave_requested:{leave.id}:{decider.id}",
        )


def _check_length(type, start_date, end_date):
    """Longer leaves exist (parental, sabbatical): only paid days are kept short."""
    if (end_date - start_date).days > 365:
        raise ValidationError({"end_date": "Une demande de congé couvre un an au plus."})
    if type in PAID_TYPES and leave_days(start_date, end_date) > MAX_PAID_LEAVE_DAYS:
        raise ValidationError(
            {"end_date": f"{MAX_PAID_LEAVE_DAYS} jours ouvrables (4 semaines) au plus par demande."}
        )

    
@transaction.atomic
def request_leave(*, requester, type, start_date, end_date):
    if start_date < timezone.localdate():
        raise ValidationError({"start_date": "Un congé se demande à l'avance."})
    _check_length(type, start_date, end_date)
    # Locks the person: two requests sent at once are checked one after the other.
    User.objects.select_for_update().get(pk=requester.pk)
    leave = LeaveRequest(requester=requester, type=type, start_date=start_date, end_date=end_date)
    same_days = {"start_date__lte": end_date, "end_date__gte": start_date}
    if Absence.objects.filter(user=requester, **same_days).exists():
        raise LeaveConflict("Une absence est déjà enregistrée sur ces dates.")
    if LeaveRequest.objects.filter(
        requester=requester, status=LeaveRequest.Status.PENDING, **same_days
    ).exists():
        raise LeaveConflict("Une demande est déjà en attente sur ces dates.")
    leave.save()
    _tell_leave_deciders(leave)
    return leave


def _lock_pending_leave(leave_id):
    leave = LeaveRequest.objects.select_for_update().filter(pk=leave_id).first()
    if leave is None:
        raise NotFound("Demande de congé introuvable.")
    if leave.status != LeaveRequest.Status.PENDING:
        raise LeaveConflict
    return leave


def _assert_can_decide(reviewer, leave):
    """Four-eyes rule: nobody decides their own request."""
    if reviewer.pk == leave.requester_id:
        raise PermissionDenied("Vous ne pouvez pas décider de votre propre demande.")
    if reviewer.role != User.Role.ADMIN and not team_services.manages_user(
        reviewer.pk, leave.requester_id
    ):
        raise PermissionDenied("Vous ne gérez pas cette personne.")


def _close_leave(leave, *, reviewer, status, comment):
    leave.status = status
    leave.reviewer = reviewer
    leave.decided_at = timezone.now()
    leave.decision_comment = comment
    leave.save()
    record(
        actor=reviewer,
        action=AuditLog.Action.LEAVE_DECIDED,
        entity_type="LeaveRequest",
        entity_id=leave.id,
        details={
            "user": str(leave.requester_id),
            "decision": status,
            "start_date": leave.start_date.isoformat(),
            "end_date": leave.end_date.isoformat(),
        },
    )
    notify(
        leave.requester,
        "leave_decided",
        {"period": _period(leave), "decision": status, "comment": comment},
        dedup_key=f"leave_decided:{leave.id}",
    )
    return leave


@transaction.atomic
def approve_leave(*, leave_id, reviewer, comment=""):
    """Accepts the request and records the absence, both or neither."""
    leave = _lock_pending_leave(leave_id)
    _assert_can_decide(reviewer, leave)
    try:
        leave.absence = create_absence(
            actor=reviewer,
            user=leave.requester,
            type=leave.type,
            start_date=leave.start_date,
            end_date=leave.end_date,
        )
    except AbsenceOverlapError as exc:
        raise LeaveConflict("Une absence est déjà enregistrée sur ces dates.") from exc
    return _close_leave(
        leave, reviewer=reviewer, status=LeaveRequest.Status.APPROVED, comment=comment
    )


@transaction.atomic
def reject_leave(*, leave_id, reviewer, comment):
    leave = _lock_pending_leave(leave_id)
    _assert_can_decide(reviewer, leave)
    return _close_leave(
        leave, reviewer=reviewer, status=LeaveRequest.Status.REJECTED, comment=comment
    )


@transaction.atomic
def withdraw_leave(*, leave_id, actor):
    """Takes back one's own request, as long as nobody has decided."""
    leave = _lock_pending_leave(leave_id)
    if leave.requester_id != actor.pk:
        raise PermissionDenied("Vous ne pouvez annuler que vos propres demandes.")
    leave.delete()


def visible_leave_requests(user, *, scope="all"):
    """Requests the user may see.

    mine: their own. team: those they have to decide on. For an admin, the
    people without a manager. all: every request they may open or decide.
    """
    leaves = LeaveRequest.objects.select_related("requester", "reviewer")
    mine = Q(requester=user)
    if user.role == User.Role.ADMIN:
        if scope == "all":
            return leaves
        others = team_services.ids_left_to_managers(user.pk)
        team = ~mine & ~Q(requester_id__in=others)
    elif user.role == User.Role.MANAGER:
        team = Q(requester_id__in=team_services.managed_user_ids(user.pk)) & ~mine
    elif scope == "team":
        raise PermissionDenied
    else:
        team = Q(pk__in=[])
    rule = {"mine": mine, "team": team, "all": mine | team}[scope]
    return leaves.filter(rule)
