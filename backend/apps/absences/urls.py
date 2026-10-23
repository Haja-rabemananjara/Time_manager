from rest_framework.routers import SimpleRouter

from apps.absences.views import AbsenceViewSet

router = SimpleRouter()
router.register("absences", AbsenceViewSet, basename="absence")

urlpatterns = router.urls
