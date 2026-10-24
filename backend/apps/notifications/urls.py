from django.urls import path
from .push_views import PushPublicKeyView, PushSubscribeView

from .views import NotificationListView, NotificationMarkAllReadView, NotificationReadView


urlpatterns = [
    path("notifications", NotificationListView.as_view(), name="notification-list"),
    path("notifications/<uuid:pk>/read", NotificationReadView.as_view(), name="notification-read"),
    path(
        "notifications/mark-all-read",
        NotificationMarkAllReadView.as_view(),
        name="notification-mark-all-read",
    
    ),
    path("push/keys", PushPublicKeyView.as_view(), name="push-public-key"),
    path("push/subscribe", PushSubscribeView.as_view(), name="push-subscribe"),
]
