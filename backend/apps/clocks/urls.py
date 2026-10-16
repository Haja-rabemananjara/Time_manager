from django.urls import path

from .views import ClockInView, ClockOutView

urlpatterns = [
    path("clocks/in", ClockInView.as_view(), name="clock-in"),
    path("clocks/out", ClockOutView.as_view(), name="clock-out"),
]
