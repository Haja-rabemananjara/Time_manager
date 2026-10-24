from django.conf import settings
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.notifications.models import PushSubscription


class SubscribeSerializer(serializers.Serializer):
    endpoint = serializers.URLField(max_length=500)
    keys = inline_serializer(
        name="PushKeys",
        fields={
            "p256dh": serializers.CharField(max_length=255),
            "auth": serializers.CharField(max_length=255),
        },
    )


class UnsubscribeSerializer(serializers.Serializer):
    endpoint = serializers.URLField(max_length=500)


class PushPublicKeyView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        responses=inline_serializer(
            name="PushPublicKey", fields={"public_key": serializers.CharField()}
        ),
        summary="Clé publique VAPID",
    )
    def get(self, request):
        if not settings.VAPID_PUBLIC_KEY:
            return Response(
                {"error": {"message": "Les notifications push ne sont pas configurées."}},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"public_key": settings.VAPID_PUBLIC_KEY})


class PushSubscribeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=SubscribeSerializer, responses={201: None}, summary="S'abonner au push")
    def post(self, request):
        serializer = SubscribeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        # Upsert on endpoint: the same browser re-subscribing (or another
        # account on the same browser) takes over the existing row.
        PushSubscription.objects.update_or_create(
            endpoint=data["endpoint"],
            defaults={
                "user": request.user,
                "p256dh_key": data["keys"]["p256dh"],
                "auth_key": data["keys"]["auth"],
                "user_agent": request.headers.get("User-Agent", "")[:255],
            },
        )
        return Response(status=status.HTTP_201_CREATED)

    @extend_schema(request=UnsubscribeSerializer, responses={204: None}, summary="Se désabonner")
    def delete(self, request):
        serializer = UnsubscribeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # Filtered on the user: another user's endpoint is simply not found.
        PushSubscription.objects.filter(
            user=request.user, endpoint=serializer.validated_data["endpoint"]
        ).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)