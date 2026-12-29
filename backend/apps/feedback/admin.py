from django.contrib import admin

from apps.feedback.models import Feedback


@admin.register(Feedback)
class FeedbackAdmin(admin.ModelAdmin):
    list_display = ("created_at", "category", "status", "author", "page")
    list_filter = ("status", "category")
    search_fields = ("message",)
    readonly_fields = ("author", "category", "message", "page", "created_at")
