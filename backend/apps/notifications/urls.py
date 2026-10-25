from django.urls import path

from .views import NotificationListView, NotificationMarkAllReadView, NotificationReadView

urlpatterns = [
    path("notifications", NotificationListView.as_view(), name="notification-list"),
    path("notifications/<uuid:pk>/read", NotificationReadView.as_view(), name="notification-read"),
    path(
        "notifications/mark-all-read",
        NotificationMarkAllReadView.as_view(),
        name="notification-mark-all-read",
    ),
]
