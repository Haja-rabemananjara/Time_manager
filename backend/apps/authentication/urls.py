from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import LoginView, LogoutView, ChangePasswordView

urlpatterns = [
    path("login", LoginView.as_view(), name="auth-login"),
    path("refresh", TokenRefreshView.as_view(), name="auth-refresh"),
    path("logout", LogoutView.as_view(), name="auth-logout"),
<<<<<<< HEAD
]
=======
    path("change-password", ChangePasswordView.as_view(), name="auth-change-password"),
]
>>>>>>> origin/develop
