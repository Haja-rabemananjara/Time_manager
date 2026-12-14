from rest_framework import serializers

MAX_MESSAGES = 20
MAX_LENGTH = 6000


class AssistantMessageSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=["user", "assistant"])
    content = serializers.CharField(max_length=MAX_LENGTH)


class AssistantQuestionSerializer(serializers.Serializer):
    team = serializers.UUIDField()
    messages = AssistantMessageSerializer(many=True, allow_empty=False, max_length=MAX_MESSAGES)

    def validate_messages(self, messages):
        if messages[0]["role"] != "user" or messages[-1]["role"] != "user":
            raise serializers.ValidationError(
                "La conversation commence et finit par une question de l'utilisateur."
            )
        return messages


class AssistantStatusSerializer(serializers.Serializer):
    enabled = serializers.BooleanField(help_text="Faux tant que la clé d'API est vide.")


class AssistantSourceSerializer(serializers.Serializer):
    label = serializers.CharField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()


class AssistantAnswerSerializer(serializers.Serializer):
    answer = serializers.CharField()
    sources = AssistantSourceSerializer(many=True, help_text="Données lues pour répondre.")
