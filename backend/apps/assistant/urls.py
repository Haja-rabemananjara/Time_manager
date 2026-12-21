from django.urls import path

from apps.assistant.views import AssistantView

urlpatterns = [path("assistant/", AssistantView.as_view(), name="assistant")]
