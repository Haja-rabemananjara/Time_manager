from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView


class IsManager(BasePermission):
    """Allow access to managers and admins."""

    def has_permission(self, request: Request, view: APIView) -> bool:  # type: ignore[override]
        return request.user.is_authenticated and request.user.role in (
            "manager",
            "admin",
        )


class IsAdmin(BasePermission):
    """Allow access to admins only."""

    def has_permission(self, request: Request, view: APIView) -> bool:  # type: ignore[override]
        return request.user.is_authenticated and request.user.role == "admin"
