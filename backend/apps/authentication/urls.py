from django.urls import path

from .views import (
    ChangePasswordView,
    ForgotPasswordView,
    LoginView,
    LogoutView,
    MfaConfirmView,
    MfaDisableView,
    MfaRecoveryCodesView,
    MfaSetupView,
    MfaStatusView,
    MfaVerifyView,
    MicrosoftLoginView,
    OtherSessionsView,
    RefreshView,
    ResetPasswordView,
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
    path("forgot-password", ForgotPasswordView.as_view(), name="auth-forgot-password"),
    path("reset-password", ResetPasswordView.as_view(), name="auth-reset-password"),
    path("mfa", MfaStatusView.as_view(), name="auth-mfa"),
    path("mfa/setup", MfaSetupView.as_view(), name="auth-mfa-setup"),
    path("mfa/confirm", MfaConfirmView.as_view(), name="auth-mfa-confirm"),
    path("mfa/verify", MfaVerifyView.as_view(), name="auth-mfa-verify"),
    path("mfa/recovery-codes", MfaRecoveryCodesView.as_view(), name="auth-mfa-recovery-codes"),
    path("mfa/disable", MfaDisableView.as_view(), name="auth-mfa-disable"),
]
