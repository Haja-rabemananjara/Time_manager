from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.generics import ListAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.notifications.selectors import get_notifications
from apps.notifications.serializers import NotificationSerializer
from apps.notifications.services import mark_all_as_read, mark_as_read
from core.pagination import StandardPagination


class NotificationListView(ListAPIView):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = StandardPagination

    def get_queryset(self):  # type: ignore
        unread = self.request.query_params.get("unread") == "true"  # type: ignore
        return get_notifications(self.request.user, unread_only=unread)


class NotificationReadView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        request=None,
        responses=NotificationSerializer,
        summary="Marquer une notification comme lue",
    )
    def patch(self, request, pk):
        notification = mark_as_read(request.user, pk)
        return Response(NotificationSerializer(notification).data)


class NotificationMarkAllReadView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        request=None,
        responses=inline_serializer(
            name="MarkAllReadResponse",
            fields={"updated": serializers.IntegerField()},
        ),
        summary="Marquer toutes les notifications comme lues",
    )
    def post(self, request):
        updated = mark_all_as_read(request.user)
        return Response({"updated": updated})
