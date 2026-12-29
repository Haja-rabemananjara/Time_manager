from rest_framework.routers import SimpleRouter

from apps.absences.views import AbsenceViewSet, LeaveRequestViewSet

router = SimpleRouter()
router.register("absences", AbsenceViewSet, basename="absence")
router.register("leave-requests", LeaveRequestViewSet, basename="leave-request")

urlpatterns = router.urls
