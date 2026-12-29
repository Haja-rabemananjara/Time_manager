"""Shared test setup.

Tests run offline: they only reach the test database and Redis. A call to any
other host (Microsoft, a push service, a weather API...) fails the test at
once, instead of passing on a developer machine and breaking on a CI runner
without Internet. Mock the outside service instead.

Each test also starts with an empty cache, so the login rate limit kept in
Redis by one run does not answer 429 to the next one.
"""

import socket
from urllib.parse import urlparse

import pytest
from django.conf import settings
from django.core.cache import cache


class NetworkAccessBlocked(RuntimeError):
    """Not an OSError, so no library mistakes it for a network outage and goes on."""


def _local_hosts():
    hosts = {None, "localhost", "127.0.0.1", "::1"}
    hosts.update(db.get("HOST") or "localhost" for db in settings.DATABASES.values())
    for backend in settings.CACHES.values():
        location = backend.get("LOCATION", "")
        if "://" in location:
            hosts.add(urlparse(location).hostname)
    return hosts


@pytest.fixture(autouse=True)
def no_internet(monkeypatch):
    allowed = _local_hosts()
    resolve = socket.getaddrinfo

    def local_only(host, *args, **kwargs):
        if host not in allowed:
            raise NetworkAccessBlocked(f"Les tests ne sortent pas sur Internet : {host}")
        return resolve(host, *args, **kwargs)

    monkeypatch.setattr(socket, "getaddrinfo", local_only)


@pytest.fixture(autouse=True)
def empty_cache():
    cache.clear()
