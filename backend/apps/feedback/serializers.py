from rest_framework import serializers

from apps.feedback.models import MESSAGE_MAX_LENGTH, Feedback


class FeedbackCreateSerializer(serializers.ModelSerializer):
    message = serializers.CharField(max_length=MESSAGE_MAX_LENGTH, trim_whitespace=True)
    page = serializers.CharField(max_length=200, required=False, allow_blank=True)

    class Meta:
        model = Feedback
        fields = ["id", "category", "message", "page", "status", "created_at"]
        read_only_fields = ["id", "status", "created_at"]


class FeedbackAuthorSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    first_name = serializers.CharField()
    last_name = serializers.CharField()
    email = serializers.EmailField()


class FeedbackSerializer(serializers.ModelSerializer):
    """What the admins read. Only the status can change."""

    author = FeedbackAuthorSerializer(read_only=True, allow_null=True)

    class Meta:
        model = Feedback
        fields = ["id", "author", "category", "message", "page", "status", "created_at"]
        read_only_fields = ["id", "author", "category", "message", "page", "created_at"]


class FeedbackQuerySerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Feedback.Status.choices, required=False)
    category = serializers.ChoiceField(choices=Feedback.Category.choices, required=False)
