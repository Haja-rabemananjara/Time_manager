from django.urls import path

from apps.reports.views import EmployeeReportView, TeamReportView

urlpatterns = [
    path("reports/employee/<uuid:user_id>/", EmployeeReportView.as_view(), name="report-employee"),
    path("reports/team/<uuid:team_id>/", TeamReportView.as_view(), name="report-team"),
]
