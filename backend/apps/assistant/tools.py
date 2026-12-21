"""What the assistant may read: the figures of one team, and nothing else.

The team is chosen by the view, after the access check, and is never a
parameter: no wording of a question can reach another team. Every figure comes
from the services behind the reports page, so the assistant cannot contradict
the screen. Nothing here writes.
"""

from dataclasses import dataclass, field

from apps.assistant.pseudonyms import Pseudonyms
from apps.reports import alerts, kpis, selectors
from apps.reports.serializers import ReportPeriodSerializer
from apps.teams.models import Team


class ToolInputError(ValueError):
    """The model gave a wrong date or an unknown code. The text is sent back to it."""


def _period(date_from, date_to):
    params = ReportPeriodSerializer(data={"from": date_from, "to": date_to})
    if not params.is_valid():
        errors = "; ".join(str(error) for rows in params.errors.values() for error in rows)
        raise ToolInputError(errors)
    return params.validated_data["from"], params.validated_data["to"]


@dataclass
class TeamData:
    """The read-only questions one can ask about a team.

    `sources` keeps what was read, to show under the answer.
    """

    team: Team
    pseudonyms: Pseudonyms
    sources: list = field(default_factory=list)

    def _read(self, label, date_from, date_to):
        start, end = _period(date_from, date_to)
        source = {"label": label, "date_from": start, "date_to": end}
        if source not in self.sources:
            self.sources.append(source)
        return start, end, list(selectors.team_members_during(self.team, start, end))

    def indicators(self, date_from, date_to):
        start, end, users = self._read("Indicateurs de l'équipe", date_from, date_to)
        before_start, before_end = kpis.comparison_period(start, end)
        arrivals = kpis.arrivals_histogram(users, start, end)
        return {
            "members": len(users),
            "compared_with": {"from": before_start, "to": before_end},
            "indicators": [
                {key: kpi[key] for key in ("label", "unit", "value", "previous", "trend")}
                for kpi in kpis.global_report(users, start, end)
            ],
            "arrivals": {key: arrivals[key] for key in ("tolerance", "total", "late")},
        }

    def members(self, date_from, date_to):
        start, end, users = self._read("Détail par collaborateur", date_from, date_to)
        rows = []
        for stats in selectors.members_stats(users, start, end):
            slots = stats["planned_slots"]
            rows.append(
                {
                    "person": self.pseudonyms.code(stats["user"]),
                    "worked_hours": stats["total_hours"],
                    "contract_hours": stats["due_hours"],
                    "gap_hours": stats["gap_hours"],
                    "worked_days": stats["worked_days"],
                    "hours_per_worked_day": stats["daily_avg"],
                    "late_arrivals": stats["late_count"],
                    "planned_days_on_site": sum(day["on_site"] for day in slots),
                    "planned_days_remote": sum(day["remote"] for day in slots),
                }
            )
        return {"members": rows}

    def alerts(self, date_from, date_to):
        start, end, users = self._read("Points d'attention", date_from, date_to)
        return {
            "alerts": [
                {
                    "person": self.pseudonyms.code(alert["user"]),
                    "severity": alert["severity"],
                    "title": alert["title"],
                    "detail": self.pseudonyms.mask(alert["detail"]),
                    "from": alert["period_start"],
                    "to": alert["period_end"],
                }
                for alert in alerts.build(users, start, end)
            ]
        }

    def history(self, date_from, date_to):
        start, end, users = self._read("Évolution mois par mois", date_from, date_to)
        return {
            "months": [
                {
                    "from": month["date_from"],
                    "to": month["date_to"],
                    "indicators": {
                        f"{kpi['label']} ({kpi['unit']})": kpi["value"] for kpi in month["kpis"]
                    },
                }
                for month in kpis.monthly_history(users, start, end)
            ]
        }

    def person_hours(self, person, date_from, date_to):
        user = self.pseudonyms.find(person)
        if user is None:
            raise ToolInputError(f"Code inconnu : {person}.")
        start, end, users = self._read("Heures d'un collaborateur", date_from, date_to)
        if user not in users:
            raise ToolInputError("Cette personne n'était pas dans l'équipe sur cette période.")
        report = selectors.employee_hours(user, start, end)
        return {
            "person": self.pseudonyms.code(user),
            "total_hours": report["total_hours"],
            "weeks": report["weeks"],
            "worked_days": [day for day in report["days"] if day["hours"] > 0],
        }
