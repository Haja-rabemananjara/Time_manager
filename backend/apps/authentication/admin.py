from django.contrib import admin

from .models import Session, TotpDevice


@admin.register(Session)
class SessionAdmin(admin.ModelAdmin):
    list_display = ("user", "device", "created_at", "last_seen_at", "revoked_at")
    list_filter = ("revoked_at",)
    search_fields = ("user__email",)
    readonly_fields = ("id", "user", "device", "created_at", "last_seen_at")


@admin.register(TotpDevice)
class TotpDeviceAdmin(admin.ModelAdmin):
    list_display = ("user", "confirmed_at", "created_at")
    search_fields = ("user__email",)
    exclude = ("encrypted_secret", "last_used_step")
    readonly_fields = ("user", "confirmed_at", "created_at")
