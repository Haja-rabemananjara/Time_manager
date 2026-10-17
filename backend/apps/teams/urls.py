from rest_framework.routers import SimpleRouter

from apps.teams.views import TeamViewSet

router = SimpleRouter()
router.register("teams", TeamViewSet, basename="team")

urlpatterns = router.urls
