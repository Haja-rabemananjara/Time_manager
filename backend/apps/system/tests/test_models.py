import pytest
from django.apps import apps as django_apps

from apps.system.models import SystemSettings


class _Stub:
    """Fake instance: every attribute returns its own name."""

    def __getattr__(self, name):
        return name


def _project_models():
    return [
        model
        for config in django_apps.get_app_configs()
        if config.name.startswith("apps.")
        for model in config.get_models()
        if "__str__" in model.__dict__
    ]


@pytest.mark.parametrize("model", _project_models(), ids=lambda m: m.__name__)
def test_str_returns_a_string(model):
    assert isinstance(model.__str__(_Stub()), str)


@pytest.mark.django_db
def test_system_settings_load_is_a_singleton():
    first = SystemSettings.load()
    second = SystemSettings.load()
    assert first.pk == second.pk == 1
    assert SystemSettings.objects.count() == 1
