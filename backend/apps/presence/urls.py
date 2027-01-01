from django.urls import path

from apps.presence.views import PresenceTodayView

urlpatterns = [
    path("presence/today", PresenceTodayView.as_view(), name="presence-today"),
]
