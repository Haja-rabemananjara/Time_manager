ARG PYTHON_VERSION=3.12

# --- builder ---
FROM python:${PYTHON_VERSION}-slim AS builder

ENV PYTHONDONTWRITEBYTECODE=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    VIRTUAL_ENV=/opt/venv \
    PATH=/opt/venv/bin:$PATH

RUN python -m venv /opt/venv

WORKDIR /build
COPY requirements/ requirements/
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --no-compile --only-binary :all: --require-hashes -r requirements/prod.txt

# --- dev ---
FROM builder AS dev

ENV PYTHONUNBUFFERED=1 \
    DJANGO_SETTINGS_MODULE=config.settings.dev

RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --no-compile --only-binary :all: --require-hashes -r requirements/dev.txt

WORKDIR /app
EXPOSE 8000
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]

# --- runner ---
FROM python:${PYTHON_VERSION}-slim AS runner

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    VIRTUAL_ENV=/opt/venv \
    PATH=/opt/venv/bin:$PATH \
    DJANGO_SETTINGS_MODULE=config.settings.prod

RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && apt-get install -y --no-install-recommends --only-upgrade libc6 libc-bin \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --home-dir /home/app --shell /usr/sbin/nologin app \
 && mkdir -p /home/app /app/staticfiles /app/media \
 && chown app:app /home/app /app/staticfiles /app/media

COPY --from=builder /opt/venv /opt/venv

WORKDIR /app
# Only what the server runs: nothing else of the folder can reach the image.
COPY manage.py gunicorn.conf.py ./
COPY config/ config/
COPY core/ core/
COPY apps/ apps/

RUN DJANGO_SECRET_KEY=build-only DJANGO_ALLOWED_HOSTS=localhost \
    POSTGRES_DB=x POSTGRES_USER=x POSTGRES_PASSWORD=x \
    REDIS_URL=redis://localhost:6379/0 MFA_ENCRYPTION_KEY=build-only \
    python manage.py collectstatic --noinput \
 && chown -R app:app /app/staticfiles

# Compiled once here: the app user cannot write .pyc files, so every worker
# would compile Django and the app again at each start.
RUN python -m compileall -q -j 0 /opt/venv/lib /app

USER 10001:10001
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=4)"]

CMD ["gunicorn", "config.wsgi:application", "--config", "gunicorn.conf.py"]
