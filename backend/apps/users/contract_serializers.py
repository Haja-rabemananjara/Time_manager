from decimal import Decimal

from rest_framework import serializers

from apps.users.models import User, WorkContract


class ContractUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "first_name", "last_name"]
        read_only_fields = fields


class WorkContractSerializer(serializers.ModelSerializer):
    user = ContractUserSerializer(read_only=True)

    class Meta:
        model = WorkContract
        fields = ["id", "user", "weekly_hours", "start_date", "end_date"]
        read_only_fields = fields


class WorkContractCreateSerializer(serializers.Serializer):
    user_id = serializers.PrimaryKeyRelatedField(
        source="user",
        queryset=User.objects.filter(is_active=True),
    )
    weekly_hours = serializers.DecimalField(
        max_digits=4,
        decimal_places=2,
        min_value=Decimal("0.01"),
        max_value=Decimal("48"),
    )
    start_date = serializers.DateField()
