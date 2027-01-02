"""
URL configuration for config project.
"""

from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from django.views.decorators.http import require_http_methods
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView


@require_http_methods(["GET", "HEAD"])
def health(request):
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/health", health),
    path("api/v1/", include("apps.users.urls")),
    path("api/v1/", include("apps.clocks.urls")),
    path("api/v1/", include("apps.teams.urls")),
    path("api/v1/", include("apps.corrections.urls")),
    path("api/v1/", include("apps.schedules.urls")),
    path("api/v1/", include("apps.absences.urls")),
    path("api/v1/", include("apps.presence.urls")),
    path("api/v1/", include("apps.reports.urls")),
    path("api/v1/auth/", include("apps.authentication.urls")),
    path("api/v1/", include("apps.notifications.urls")),
    path("api/v1/", include("apps.administration.urls")),
    path("api/v1/", include("apps.audit.urls")),
    path("api/v1/", include("apps.assistant.urls")),
    path("api/v1/", include("apps.feedback.urls")),
    path("api/v1/", include("apps.system.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
]
