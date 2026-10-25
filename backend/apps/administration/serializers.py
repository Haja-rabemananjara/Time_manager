from rest_framework import serializers

from apps.teams.serializers import TeamWriteSerializer
from apps.users.models import User
from apps.users.serializers import UserCreateSerializer


class BootstrapManagerSerializer(UserCreateSerializer):
    """User creation payload without the role, which is always manager."""

    class Meta(UserCreateSerializer.Meta):
        fields = ["email", "first_name", "last_name", "phone", "pole", "password"]


class RoleChangeSerializer(serializers.Serializer):
    """Payload for an admin role change."""

    role = serializers.ChoiceField(choices=User.Role.choices)


class TeamManagerChangeSerializer(TeamWriteSerializer):
    """Payload for an admin team manager reassignment."""

    class Meta(TeamWriteSerializer.Meta):
        fields = ["manager_id"]
