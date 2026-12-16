from django.urls import path

from .views import ChangePasswordView, LoginView, LogoutView, MicrosoftLoginView, RefreshView

urlpatterns = [
    path("login", LoginView.as_view(), name="auth-login"),
    path("microsoft", MicrosoftLoginView.as_view(), name="auth-microsoft"),
    path("refresh", RefreshView.as_view(), name="auth-refresh"),
    path("logout", LogoutView.as_view(), name="auth-logout"),
    path("change-password", ChangePasswordView.as_view(), name="auth-change-password"),
]
