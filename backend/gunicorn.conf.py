"""Gunicorn configuration for Time Manager.

Each value can be overridden via environment variable without rebuilding the image.
Default sizing: 2 x CPU + 1 workers, 4 threads each.
"""

import multiprocessing
import os

bind = os.getenv("GUNICORN_BIND", "0.0.0.0:8000")

workers = int(os.getenv("GUNICORN_WORKERS", multiprocessing.cpu_count() * 2 + 1))
worker_class = "gthread"
threads = int(os.getenv("GUNICORN_THREADS", "4"))

# The app is loaded once, then shared by the workers instead of loaded by each.
preload_app = True

timeout = int(os.getenv("GUNICORN_TIMEOUT", "30"))
graceful_timeout = 30
keepalive = 5
max_requests = 1000
max_requests_jitter = 100

worker_tmp_dir = "/dev/shm"

accesslog = "-"
errorlog = "-"
loglevel = os.getenv("GUNICORN_LOG_LEVEL", "info")

forwarded_allow_ips = "*"


def when_ready(server):
    """Load the routes before the workers start.

    Django reads them, and every view with them, on the first request: each
    worker would make one user wait for it.
    """
    from django.urls import get_resolver

    _ = get_resolver().url_patterns
