from .base import *

DEBUG = True
ALLOWED_HOSTS = ["*"]

# Base SQLite pour développement rapide local (sera remplacée par Postgres dans Docker)
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
    }
}
