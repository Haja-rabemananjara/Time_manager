from django.urls import path

from .views import (
    ChangePasswordView,
    LoginView,
    LogoutView,
    MicrosoftLoginView,
    OtherSessionsView,
    RefreshView,
    SessionDetailView,
    SessionListView,
)

urlpatterns = [
    path("login", LoginView.as_view(), name="auth-login"),
    path("microsoft", MicrosoftLoginView.as_view(), name="auth-microsoft"),
    path("refresh", RefreshView.as_view(), name="auth-refresh"),
    path("logout", LogoutView.as_view(), name="auth-logout"),
    path("sessions", SessionListView.as_view(), name="auth-sessions"),
    path("sessions/others", OtherSessionsView.as_view(), name="auth-sessions-others"),
    path("sessions/<uuid:pk>", SessionDetailView.as_view(), name="auth-session"),
    path("change-password", ChangePasswordView.as_view(), name="auth-change-password"),
]
