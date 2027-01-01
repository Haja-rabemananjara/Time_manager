"""Monthly statement of one person's hours, as a PDF.

It gathers what the reports already compute, day by day, for the person to
keep. It holds no pay: the application knows hours, never salaries.
"""

import io
from datetime import timedelta
from xml.sax.saxutils import escape

from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from apps.absences.selectors import absence_labels
from apps.clocks.selectors import LOCAL_TZ
from apps.reports import kpis, selectors
from apps.reports.exports import BRAND, STRIPE, _clock
from core.holidays import holiday_name, is_workday

WEEKDAYS = ("lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim.")
MONTHS = (
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
)
TO_FIX = "Départ à régulariser"
NOTICE = (
    "Ce relevé récapitule les heures pointées, sans les pauses entre deux pointages. "
    "Ce n'est pas un bulletin de paie. "
    "Une correction validée après cette date n'y figure pas : téléchargez-le à nouveau."
)


def month_end(first_day):
    return kpis._next_month(first_day) - timedelta(days=1)


def month_label(first_day):
    return f"{MONTHS[first_day.month - 1]} {first_day.year}"


def _gap(total, due):
    """Total minus due, to the minute: the reader can check the subtraction."""
    return None if due is None else (round(total * 60) - round(due * 60)) / 60


def _day(day, clocks, hours, absence, is_off):
    """One line of the table: the first arrival, the last departure, the hours."""
    closed = [clock for clock in clocks if clock.clock_out and clock.status == clock.Status.ACTIVE]
    note = ""
    if len(closed) < len(clocks):
        note = TO_FIX
    elif holiday := holiday_name(day):
        note = f"Jour férié ({holiday})"
    elif absence or is_off:
        note = absence or "Absence"
    elif day.weekday() >= kpis.WORKDAYS_PER_WEEK and not clocks:
        note = "Week-end"
    return {
        "date": day,
        "arrival": min((clock.clock_in for clock in clocks), default=None),
        "departure": max((clock.clock_out for clock in closed), default=None),
        "hours": hours,
        "note": note,
    }


def build(user, first_day, *, show_sensitive):
    """The figures of the month, from the same rules as the reports."""
    last_day = month_end(first_day)
    data = kpis.period_data([user], first_day, last_day)
    [stats] = selectors.members_stats([user], first_day, last_day)
    absences = absence_labels(user, first_day, last_day, show_sensitive=show_sensitive)
    days_off = data.days_off.get(user.pk, set())
    worked = kpis.daily_hours(data, user)
    clocks = {}
    for clock in data.clocks.get(user.pk, ()):
        clocks.setdefault(clock.clock_in.astimezone(LOCAL_TZ).date(), []).append(clock)
    return {
        "user": user,
        "month": first_day,
        "contracts": [float(contract.weekly_hours) for contract in data.contracts.get(user.pk, ())],
        "total_hours": stats["total_hours"],
        "due_hours": stats["due_hours"],
        "gap_hours": _gap(stats["total_hours"], stats["due_hours"]),
        "worked_days": stats["worked_days"],
        # A day off on a week-end or a public holiday takes no working day.
        "absence_days": sum(is_workday(day) for day in days_off),
        "days": [
            _day(day, clocks.get(day, []), worked.get(day, 0.0), absences.get(day), day in days_off)
            for day in (first_day + timedelta(days=n) for n in range(last_day.day))
        ],
    }


def _time(moment):
    return f"{moment.astimezone(LOCAL_TZ):%H:%M}" if moment else ""


def _summary(sheet):
    due, gap = sheet["due_hours"], sheet["gap_hours"]
    return [
        ["Heures réalisées", "Heures dues", "Écart", "Jours travaillés", "Jours d'absence"],
        [
            _clock(sheet["total_hours"]),
            _clock(due) or "Sans contrat",
            _clock(gap, signed=True) or "-",
            str(sheet["worked_days"]),
            str(sheet["absence_days"]),
        ],
    ]


def _day_rows(sheet):
    return [
        [
            f"{WEEKDAYS[row['date'].weekday()]} {row['date']:%d/%m}",
            _time(row["arrival"]),
            _time(row["departure"]),
            _clock(row["hours"]) if row["hours"] else "",
            row["note"],
        ]
        for row in sheet["days"]
    ]


def to_pdf(sheet):
    """One A4 page: who and when, the totals, then every day of the month."""
    user = sheet["user"]
    name = f"{user.first_name} {user.last_name}".strip() or user.email
    title = f"Relevé mensuel des heures, {month_label(sheet['month'])}"
    contract = " puis ".join(f"{_clock(hours)} par semaine" for hours in sheet["contracts"])
    normal = getSampleStyleSheet()["Normal"]
    heading = ParagraphStyle("Heading", parent=normal, fontName="Helvetica-Bold", fontSize=15)
    small = ParagraphStyle("Small", parent=normal, fontSize=8, textColor=colors.HexColor("#555555"))

    summary = Table(_summary(sheet), colWidths=[36 * mm] * 5)
    summary.setStyle(
        TableStyle(
            [
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("FONTSIZE", (0, 0), (-1, 0), 8),
                ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
                ("BACKGROUND", (0, 0), (-1, -1), STRIPE),
                ("BOX", (0, 0), (-1, -1), 0.5, BRAND),
            ]
        )
    )
    week_ends = [
        ("TEXTCOLOR", (0, index), (-1, index), colors.HexColor("#6B6B6B"))
        for index, row in enumerate(sheet["days"], start=1)
        if row["note"] == "Week-end"
    ]
    days = Table(
        [["Jour", "Arrivée", "Départ", "Heures", "Remarque"], *_day_rows(sheet)],
        colWidths=[30 * mm, 26 * mm, 26 * mm, 26 * mm, 72 * mm],
        rowHeights=5.6 * mm,
        repeatRows=1,
    )
    days.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), BRAND),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (1, 0), (3, -1), "CENTER"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, STRIPE]),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.lightgrey),
                *week_ends,
            ]
        )
    )

    buffer = io.BytesIO()
    margin = 15 * mm
    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        title=f"{title}, {name}",
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin,
        bottomMargin=margin,
    )
    today = timezone.localtime(timezone=LOCAL_TZ)
    document.build(
        [
            Paragraph(title, heading),
            Spacer(1, 10),
            Paragraph(escape(name), normal),
            Paragraph(f"Contrat : {contract}" if contract else "Aucun contrat ce mois-ci", normal),
            Spacer(1, 8),
            summary,
            Spacer(1, 8),
            days,
            Spacer(1, 8),
            Paragraph(f"Établi le {today:%d/%m/%Y}. {NOTICE}", small),
        ]
    )
    return buffer.getvalue()
