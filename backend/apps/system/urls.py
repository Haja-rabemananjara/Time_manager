from django.urls import path

from apps.system.views import CompanySettingsView

urlpatterns = [
    path("system/settings", CompanySettingsView.as_view(), name="system-settings"),
]
