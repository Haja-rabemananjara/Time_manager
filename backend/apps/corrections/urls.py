from django.urls import path
from rest_framework.routers import SimpleRouter

from apps.corrections.closing_views import ClosingReminderView, ClosingView
from apps.corrections.views import CorrectionViewSet

router = SimpleRouter()
router.register("corrections", CorrectionViewSet, basename="correction")

# Before the router: "closing" would be read as the id of a request.
urlpatterns = [
    path("corrections/closing/", ClosingView.as_view(), name="correction-closing"),
    path(
        "corrections/closing/remind/",
        ClosingReminderView.as_view(),
        name="correction-closing-remind",
    ),
    *router.urls,
]
