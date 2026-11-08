"""The rate limit counter must be shared across processes, not per worker."""

import pytest
from django.core.cache.backends.redis import RedisCache

LOCATION = "redis://127.0.0.1:6379/1"
KEY = "tm:test:shared-counter"


def _make_client():
    """A fresh client, as a newly forked Gunicorn worker would build one."""
    return RedisCache(LOCATION, {})


def _redis_available():
    try:
        _make_client().set("tm:test:probe", 1, 5)
        return True
    except Exception as exc:
        print(f"Redis probe failed: {exc!r}")
        return False


@pytest.mark.skipif(not _redis_available(), reason="Redis unreachable on 127.0.0.1:6379")
def test_counter_is_shared_between_independent_clients():
    worker_a, worker_b = _make_client(), _make_client()
    worker_a.delete(KEY)
    worker_a.set(KEY, 0, 60)

    worker_a.incr(KEY)
    worker_b.incr(KEY)

    assert worker_b.get(KEY) == 2
    worker_b.delete(KEY)
