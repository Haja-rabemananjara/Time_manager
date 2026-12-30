from datetime import timedelta
from zoneinfo import ZoneInfo

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import (
    APIException,
    NotFound,
    PermissionDenied,
    ValidationError,
)

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.clocks import services as clock_services
from apps.corrections.models import CorrectionRequest
from apps.notifications.models import Notification
from apps.notifications.services import notify
from apps.system.selectors import max_clock_hours
from apps.teams import services as team_services
from apps.users.models import User

MAX_BACKDATE_DAYS = 30
BUSINESS_TZ = ZoneInfo("Europe/Paris")


class CorrectionConflict(APIException):
    status_code = 409
    default_detail = "Cette demande a changé entre-temps."
    default_code = "correction_conflict"


def _assert_believable_length(clock_in, clock_out) -> None:
    """Overtime can be declared, not a clock that would count as forgotten."""
    longest = max_clock_hours()
    if clock_out - clock_in > timedelta(hours=longest):
        raise ValidationError(f"Un pointage dure au plus {longest} heures.")

    
def _validate_proposal(clock_in, clock_out) -> None:
    now = timezone.now()
    if clock_out <= clock_in:
        raise ValidationError("Le départ doit être après l'arrivée.")
    if clock_out > now:
        raise ValidationError("Un pointage ne peut pas être dans le futur.")
    if clock_in < now - timedelta(days=MAX_BACKDATE_DAYS):
        raise ValidationError(f"Une correction remonte au plus à {MAX_BACKDATE_DAYS} jours.")
        _assert_believable_length(clock_in, clock_out)


def _lock(correction_id) -> CorrectionRequest:
    req = CorrectionRequest.objects.select_for_update().filter(pk=correction_id).first()
    if req is None:
        raise NotFound("Demande de correction introuvable.")
    return req


def _assert_can_review(reviewer, req: CorrectionRequest) -> None:
    """Four-eyes rule: nobody decides their own request."""
    if reviewer.id == req.requester_id:
        raise PermissionDenied("Vous ne pouvez pas décider de votre propre demande.")
    if reviewer.role == User.Role.ADMIN:
        return
    if reviewer.role == User.Role.MANAGER and team_services.manages_user(
        reviewer.id, req.requester_id
    ):
        return
    raise PermissionDenied("Vous ne gérez pas cette personne.")


def _day(req: CorrectionRequest) -> str:
    return req.proposed_clock_in.astimezone(BUSINESS_TZ).strftime("%d/%m/%Y")


def _tell_deciders(req: CorrectionRequest) -> None:
    """The person's managers, or the admins when nobody manages them."""
    deciders = list(team_services.managers_of(req.requester_id))
    if not deciders:
        deciders = User.objects.filter(role=User.Role.ADMIN, is_active=True).exclude(
            pk=req.requester_id
        )
    requester = req.requester
    for decider in deciders:
        notify(
            decider,
            Notification.Type.CORRECTION_SUBMITTED,
            {
                "employee_name": f"{requester.first_name} {requester.last_name}".strip(),
                "date": _day(req),
            },
            dedup_key=f"correction_submitted:{req.id}:{decider.id}",
        )


def send_closing_reminder(manager, count, until, dedup_key) -> bool:
    """Reminds a manager of the requests to decide before the month is closed."""
    waiting = "1 demande attend" if count == 1 else f"{count} demandes attendent"
    _, created = notify(
        manager,
        Notification.Type.CORRECTIONS_REMINDER,
        {"waiting": waiting, "until": until.strftime("%d/%m/%Y")},
        dedup_key=dedup_key,
    )
    return created


def _tell_requester(req: CorrectionRequest) -> None:
    notify(
        req.requester,
        Notification.Type.CORRECTION_DECIDED,
        {"date": _day(req), "decision": req.status, "comment": req.decision_comment},
        dedup_key=f"correction_decided:{req.id}",
    )


def _assert_pending(req: CorrectionRequest) -> None:
    if req.status != CorrectionRequest.Status.PENDING:
        raise CorrectionConflict("Cette demande a déjà été traitée.")


def _traced_values(req: CorrectionRequest) -> dict:
    """Who is concerned and the times before and after, for the audit log.

    The reason is free text: it stays on the request, never copied into a log
    that cannot be erased.
    """
    original = req.original_clock
    return {
        "user": str(req.requester_id),
        "before_in": original.clock_in.isoformat() if original else None,
        "before_out": (original.clock_out.isoformat() if original and original.clock_out else None),
        "after_in": req.proposed_clock_in.isoformat(),
        "after_out": req.proposed_clock_out.isoformat(),
    }


@transaction.atomic
def create_correction(*, requester, clock_in, clock_out, reason, original_clock_id=None):
    _validate_proposal(clock_in, clock_out)
    if not reason.strip():
        raise ValidationError({"reason": "Indiquez un motif."})
    if original_clock_id is not None:
        clock_services.assert_correctable(clock_id=original_clock_id, user_id=requester.id)
    try:
        with transaction.atomic():
            req = CorrectionRequest.objects.create(
                requester=requester,
                original_clock_id=original_clock_id,
                proposed_clock_in=clock_in,
                proposed_clock_out=clock_out,
                reason=reason,
            )
    except IntegrityError as exc:
        # The partial unique index allows a single pending request per clock.
        raise CorrectionConflict("Une demande est déjà en attente pour ce pointage.") from exc
    _tell_deciders(req)
    return req


@transaction.atomic
def approve(*, correction_id, reviewer, comment="", work_mode=None):
    req = _lock(correction_id)
    _assert_can_review(reviewer, req)
    _assert_pending(req)
    # Checked again: the request may be older than this rule or its setting.
    _assert_believable_length(req.proposed_clock_in, req.proposed_clock_out)

    new_clock = clock_services.replace_clock(
        user_id=req.requester_id,
        clock_in=req.proposed_clock_in,
        clock_out=req.proposed_clock_out,
        original_clock_id=req.original_clock_id,
        work_mode=work_mode,
        justification=req.reason,
    )
    req.status = CorrectionRequest.Status.APPROVED
    req.reviewer = reviewer
    req.decided_at = timezone.now()
    req.decision_comment = comment
    req.resulting_clock = new_clock
    req.save()
    record(
        actor=reviewer,
        action=AuditLog.Action.CORRECTION_DECIDED,
        entity_type="CorrectionRequest",
        entity_id=req.id,
        details={
            "decision": "approved",
            "original_clock": str(req.original_clock_id) if req.original_clock_id else None,
            "resulting_clock": str(new_clock.id),
            **_traced_values(req),
        },
    )
    _tell_requester(req)
    return req


@transaction.atomic
def reject(*, correction_id, reviewer, comment):
    if not comment.strip():
        raise ValidationError({"comment": "Expliquez le refus en quelques mots."})
    req = _lock(correction_id)
    _assert_can_review(reviewer, req)
    _assert_pending(req)

    req.status = CorrectionRequest.Status.REJECTED
    req.reviewer = reviewer
    req.decided_at = timezone.now()
    req.decision_comment = comment
    req.save()
    record(
        actor=reviewer,
        action=AuditLog.Action.CORRECTION_DECIDED,
        entity_type="CorrectionRequest",
        entity_id=req.id,
        details={"decision": "rejected", **_traced_values(req)},
    )
    _tell_requester(req)
    return req


def visible_corrections(user, *, scope="mine", status=None):
    """Requests the user may see.

    mine: their own. team: those they have to decide on. For an admin, the
    people without a manager. For a manager, their team.
    all: both, used to resolve a single request by id.
    """
    qs = CorrectionRequest.objects.select_related("requester", "reviewer", "original_clock")
    if scope == "mine":
        qs = qs.filter(requester=user)
    elif scope == "team":
        if user.role == User.Role.MANAGER:
            qs = qs.filter(requester_id__in=team_services.managed_user_ids(user.id))
        elif user.role == User.Role.ADMIN:
            others = team_services.ids_left_to_managers(user.id)
            qs = qs.exclude(requester=user).exclude(requester_id__in=others)
        else:
            raise PermissionDenied()
    elif scope == "all":
        if user.role == User.Role.MANAGER:
            managed = team_services.managed_user_ids(user.id)
            qs = qs.filter(Q(requester=user) | Q(requester_id__in=managed))
        elif user.role != User.Role.ADMIN:
            qs = qs.filter(requester=user)
    else:
        raise ValidationError({"scope": "Valeurs possibles : mine ou team."})
    return qs.filter(status=status) if status else qs
