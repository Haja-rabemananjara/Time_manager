# syntax=docker/dockerfile:1
# Backend Time Manager : Django + DRF servi par Gunicorn (issue #23).
#
# Trois étapes :
#   builder  installe les dépendances de production dans un venv isolé
#   dev      ajoute les outils de dev, lance runserver (docker-compose.yml, target: dev)
#   runner   image finale, légère, sans compilateur ni pip cache, utilisateur non-root
#
# Sans --target, c'est l'étape runner qui est construite (CI, release, prod).

ARG PYTHON_VERSION=3.12

# -----------------------------------------------------------------------------
# 1. builder : dépendances de production dans /opt/venv
# -----------------------------------------------------------------------------
FROM python:${PYTHON_VERSION}-slim AS builder

ENV PYTHONDONTWRITEBYTECODE=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    VIRTUAL_ENV=/opt/venv \
    PATH=/opt/venv/bin:$PATH

RUN python -m venv /opt/venv

WORKDIR /build

# Les fichiers de dépendances seuls d'abord : cette couche reste en cache
# tant que requirements/ ne change pas, même si le code change.
COPY requirements/ requirements/
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements/prod.txt

# -----------------------------------------------------------------------------
# 2. dev : outils de développement, rechargement automatique
# -----------------------------------------------------------------------------
FROM builder AS dev

ENV PYTHONUNBUFFERED=1 \
    DJANGO_SETTINGS_MODULE=config.settings.dev

RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements/dev.txt

WORKDIR /app
# Le code est monté en volume par docker-compose.yml : pas de COPY ici.
EXPOSE 8000
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]

# -----------------------------------------------------------------------------
# 3. runner : image de production
# -----------------------------------------------------------------------------
FROM python:${PYTHON_VERSION}-slim AS runner

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    VIRTUAL_ENV=/opt/venv \
    PATH=/opt/venv/bin:$PATH \
    DJANGO_SETTINGS_MODULE=config.settings.prod

# Utilisateur système sans shell ni mot de passe, UID fixe pour les volumes.
RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app

# Seul le venv est récupéré du builder : ni pip cache, ni fichiers de build.
COPY --from=builder /opt/venv /opt/venv

WORKDIR /app
# Le code appartient à root : l'utilisateur app peut le lire, pas le modifier.
COPY . .

# Fichiers statiques (admin Django, Swagger) générés au build.
# prod.py exige ces variables au chargement : valeurs factices, utilisées seulement
# pour charger les settings ici. Les vraies valeurs arrivent à l'exécution (env_file).
RUN DJANGO_SECRET_KEY=build-only-not-a-secret DJANGO_ALLOWED_HOSTS=localhost \
    POSTGRES_DB=build POSTGRES_USER=build POSTGRES_PASSWORD=build \
    python manage.py collectstatic --noinput

# UID numérique : vérifiable par Docker et Kubernetes (runAsNonRoot).
USER 10001:10001

EXPOSE 8000

# Utilise urllib : pas besoin d'installer curl dans l'image.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=4)"]

CMD ["gunicorn", "config.wsgi:application", "--config", "gunicorn.conf.py"]
