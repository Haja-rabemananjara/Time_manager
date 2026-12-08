from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import ChangePasswordView, LoginView, LogoutView, MicrosoftLoginView

urlpatterns = [
    path("login", LoginView.as_view(), name="auth-login"),
    path("microsoft", MicrosoftLoginView.as_view(), name="auth-microsoft"),
    path("refresh", TokenRefreshView.as_view(), name="auth-refresh"),
    path("logout", LogoutView.as_view(), name="auth-logout"),
    path("change-password", ChangePasswordView.as_view(), name="auth-change-password"),
]
