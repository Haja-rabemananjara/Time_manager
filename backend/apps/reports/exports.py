"""Hours report as CSV or PDF files, for HR and payroll (TM-65)."""

import csv
import io

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HEADER = [
    "Collaborateur",
    "Pôle",
    "Heures réalisées",
    "Heures dues",
    "Écart",
    "Jours travaillés",
    "Retards",
]
BRAND = colors.HexColor("#1E7B4E")
STRIPE = colors.HexColor("#F4F6F5")


def _hours(value):
    """French decimal, empty when unknown (no contract)."""
    return "" if value is None else f"{value:.2f}".replace(".", ",")


def _clock(value, signed=False):
    """Hours and minutes for reading, 98.25 gives 98h15; empty when unknown."""
    if value is None:
        return ""
    minutes = round(abs(value) * 60)
    sign = ""
    if signed and minutes:
        sign = "-" if value < 0 else "+"
    return f"{sign}{minutes // 60}h{minutes % 60:02d}"


def rows(per_member, readable=False):
    """One line per member, in the column order of HEADER.

    A spreadsheet needs decimals to add hours up; a printed report is read
    by people, who count in hours and minutes.
    """
    hours = _clock if readable else _hours
    gap = (lambda value: _clock(value, signed=True)) if readable else _hours
    return [
        [
            f"{m['user'].first_name} {m['user'].last_name}".strip(),
            m["user"].get_pole_display() or "",
            hours(m["total_hours"]),
            hours(m["due_hours"]),
            gap(m["gap_hours"]),
            str(m["worked_days"]),
            str(m["late_count"]),
        ]
        for m in per_member
    ]


def to_csv(per_member):
    """Semicolon CSV with a BOM, so Excel reads the accents."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";")
    writer.writerow(HEADER)
    writer.writerows(rows(per_member))
    return ("﻿" + buffer.getvalue()).encode("utf-8")


def to_pdf(per_member, date_from, date_to, subject):
    """A4 landscape table, header repeated on every page; subject names the team or person."""
    buffer = io.BytesIO()
    title = "Rapport des heures"
    period = f"{subject} · du {date_from:%d/%m/%Y} au {date_to:%d/%m/%Y}"
    document = SimpleDocTemplate(buffer, pagesize=landscape(A4), title=f"{title}, {subject}")
    styles = getSampleStyleSheet()
    centered = ParagraphStyle("Centered", parent=styles["Normal"], alignment=TA_CENTER)
    table = Table([HEADER, *rows(per_member, readable=True)], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), BRAND),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (2, 0), (-1, -1), "RIGHT"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, STRIPE]),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.lightgrey),
            ]
        )
    )
    document.build(
        [
            Paragraph(title, styles["Title"]),
            Paragraph(period, centered),
            Spacer(1, 12),
            table,
        ]
    )
    return buffer.getvalue()
