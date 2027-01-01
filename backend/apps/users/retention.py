"""What stays and what goes when an account is anonymized (see docs/RGPD.md).

The hours, contracts and schedules stay: they have to be kept, and without a
name they no longer point at anyone. What is erased is what still could:
free texts, health or family reasons, IP addresses, devices, messages.
"""


def erase_traces(user):
    """Erases what still identifies the person outside their account."""
    user.correction_requests.update(reason="", decision_comment="")
    user.clocks.update(justification="", client_ip=None)

    absence = user.absences.model
    user.absences.filter(type__in=absence.SENSITIVE_TYPES).update(type=absence.Type.OTHER)
    user.leave_requests.update(decision_comment="")
    user.leave_requests.filter(type__in=absence.SENSITIVE_TYPES).update(type=absence.Type.OTHER)
    slot = user.schedules.model
    user.schedules.filter(type=slot.Type.SICK).update(type=slot.Type.LEAVE)

    # The remark is about the app: it stays, without its author.
    user.feedback.update(author=None)
    user.sessions.all().delete()
    user.push_subscriptions.all().delete()
    user.notifications.all().delete()
