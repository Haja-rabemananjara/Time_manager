from rest_framework.routers import SimpleRouter

from apps.schedules.views import ScheduleTemplateViewSet, ScheduleViewSet

router = SimpleRouter()
router.register("schedules", ScheduleViewSet, basename="schedule")
router.register("schedule-templates", ScheduleTemplateViewSet, basename="schedule-template")

urlpatterns = router.urls
