from rest_framework.routers import SimpleRouter

from apps.users.contract_views import WorkContractViewSet
from apps.users.views import UserViewSet

router = SimpleRouter()
router.register("users", UserViewSet, basename="user")
router.register("contracts", WorkContractViewSet, basename="contract")

urlpatterns = router.urls
