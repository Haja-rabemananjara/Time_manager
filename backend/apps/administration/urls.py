from django.urls import path

from apps.administration.views import BootstrapView, TeamManagerView, UserRoleView

urlpatterns = [
    path("admin/bootstrap", BootstrapView.as_view(), name="admin-bootstrap"),
    path("admin/users/<uuid:pk>/role", UserRoleView.as_view(), name="admin-user-role"),
    path("admin/teams/<uuid:pk>/manager", TeamManagerView.as_view(), name="admin-team-manager"),
]
