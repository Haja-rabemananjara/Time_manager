from django.urls import path

from apps.reports.anomaly_views import TeamAnomaliesView
from apps.reports.comparison_views import TeamComparisonView
from apps.reports.views import (
    AlertsView,
    ArrivalsReportView,
    EmployeeReportView,
    ExportReportView,
    GlobalReportView,
    KpiHistoryView,
    TeamReportView,
    TeamTrendsView,
    TimesheetView,
)

urlpatterns = [
    path("reports/employee/<uuid:user_id>/", EmployeeReportView.as_view(), name="report-employee"),
    path("reports/team/<uuid:team_id>/", TeamReportView.as_view(), name="report-team"),
    path(
        "reports/team/<uuid:team_id>/anomalies/",
        TeamAnomaliesView.as_view(),
        name="report-team-anomalies",
    ),
    path(
        "reports/team/<uuid:team_id>/trends/", TeamTrendsView.as_view(), name="report-team-trends"
    ),
    path("reports/global/", GlobalReportView.as_view(), name="report-global"),
    path("reports/teams-comparison/", TeamComparisonView.as_view(), name="report-team-comparison"),
    path("reports/arrivals/", ArrivalsReportView.as_view(), name="report-arrivals"),
    path("reports/alerts/", AlertsView.as_view(), name="report-alerts"),
    path("reports/history/", KpiHistoryView.as_view(), name="report-history"),
    path("reports/timesheet/", TimesheetView.as_view(), name="report-timesheet"),
    path(
        "reports/export/csv/",
        ExportReportView.as_view(),
        {"file_format": "csv"},
        name="report-export-csv",
    ),
    path(
        "reports/export/pdf/",
        ExportReportView.as_view(),
        {"file_format": "pdf"},
        name="report-export-pdf",
    ),
]
