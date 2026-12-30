from django.urls import path

from .views import (
    ClockCurrentView,
    ClockHistoryView,
    ClockInView,
    ClockOutView,
    ClockReviewView,
    ClockSummaryView,
    KioskCodeView,
    PresenceView,
)

urlpatterns = [
    path("clocks/in", ClockInView.as_view(), name="clock-in"),
    path("clocks/out", ClockOutView.as_view(), name="clock-out"),
    path("clocks/me", ClockHistoryView.as_view(), name="clock-me"),
    path("clocks/me/summary", ClockSummaryView.as_view(), name="clock-me-summary"),
    path("clocks/me/review", ClockReviewView.as_view(), name="clock-me-review"),
    path("clocks/me/current", ClockCurrentView.as_view(), name="clock-me-current"),
    path("presence", PresenceView.as_view(), name="presence"),
    path("kiosks/code", KioskCodeView.as_view(), name="kiosk-code"),
]
