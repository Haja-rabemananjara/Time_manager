from rest_framework import serializers

from apps.teams.models import Team, TeamMembership
from apps.users.models import User


class TeamManagerSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "first_name", "last_name"]
        read_only_fields = fields


class TeamSerializer(serializers.ModelSerializer):
    manager = TeamManagerSerializer(read_only=True)
    member_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Team
        fields = ["id", "name", "description", "manager", "member_count", "created_at"]
        read_only_fields = fields


class TeamWriteSerializer(serializers.ModelSerializer):
    manager_id = serializers.PrimaryKeyRelatedField(
        source="manager",
        queryset=User.objects.filter(
            is_active=True,
            role__in=[User.Role.MANAGER, User.Role.ADMIN],
        ),
    )

    class Meta:
        model = Team
        fields = ["name", "description", "manager_id"]

    def validate(self, attrs):
        actor = self.context["request"].user
        new_manager = attrs.get("manager")
        changes_manager = self.instance is not None and new_manager not in (
            None,
            self.instance.manager,
        )
        if changes_manager and actor.role != User.Role.ADMIN:
            raise serializers.ValidationError(
                {"manager_id": "Seul un administrateur peut changer le manager d'une équipe."}
            )
        return attrs


class TeamMemberSerializer(serializers.ModelSerializer):
    user = TeamManagerSerializer(read_only=True)

    class Meta:
        model = TeamMembership
        fields = ["id", "user", "joined_at", "left_at"]
        read_only_fields = fields


class AddMemberSerializer(serializers.Serializer):
    user_id = serializers.PrimaryKeyRelatedField(
        source="user",
        queryset=User.objects.filter(is_active=True),
    )
