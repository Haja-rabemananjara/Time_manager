from django.urls import path

from apps.feedback.views import FeedbackListCreateView, FeedbackStatusView

urlpatterns = [
    path("feedback/", FeedbackListCreateView.as_view(), name="feedback-list"),
    path("feedback/<uuid:pk>/", FeedbackStatusView.as_view(), name="feedback-detail"),
]
