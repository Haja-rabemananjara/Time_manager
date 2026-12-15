from rest_framework import serializers

from apps.feedback.models import MESSAGE_MAX_LENGTH, Feedback


class FeedbackCreateSerializer(serializers.ModelSerializer):
    message = serializers.CharField(max_length=MESSAGE_MAX_LENGTH, trim_whitespace=True)
    page = serializers.CharField(max_length=200, required=False, allow_blank=True)

    class Meta:
        model = Feedback
        fields = ["id", "category", "message", "page", "status", "created_at"]
        read_only_fields = ["id", "status", "created_at"]
