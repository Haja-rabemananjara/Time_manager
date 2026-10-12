# Images Docker de Time Manager

Issue #23 : Dockerfiles multi-stage du backend et du frontend.

## Ce que contient chaque image

| Image | Étapes | Image finale | Utilisateur |
|---|---|---|---|
| `backend/Dockerfile` | `builder` → `dev` → `runner` | Python 3.12 slim + venv + code, servie par Gunicorn sur le port 8000 | `10001`, non-root |
| `frontend/Dockerfile` | `deps` → `dev` → `builder` → `runner` | Nginx non-root + `dist/` uniquement, port 8080 | `nginx`, non-root |

Sans `--target`, Docker construit la dernière étape, `runner` : c'est l'image de production, utilisée par la CI et la release. L'étape `dev` sert au `docker-compose.yml` de développement.

## Pourquoi ces choix

- **Multi-stage** : les outils de build (pip cache, Node, node_modules) restent dans les étapes intermédiaires. L'image finale du frontend ne contient même pas Node, seulement les fichiers statiques et Nginx.
- **Dépendances copiées avant le code** : la couche `pip install` / `npm ci` reste en cache tant que `requirements/` ou `package-lock.json` ne changent pas. Modifier une ligne de code ne réinstalle rien.
- **Cache de build** (`--mount=type=cache`) : les téléchargements pip et npm sont réutilisés entre deux builds, sans grossir l'image.
- **Non-root partout** : le backend tourne sous l'UID 10001, sans shell. Le code appartient à root : un attaquant qui prendrait la main sur l'application ne pourrait pas le modifier. Le frontend utilise la variante officielle `nginx-unprivileged`.
- **Healthchecks intégrés** : `docker compose up --wait` et la CI savent quand chaque service est vraiment prêt.
- **`.dockerignore`** : ni `.env`, ni `.git`, ni `node_modules`, ni tests dans les images. Plus petit, plus rapide, et aucun secret copié par erreur.

## Configuration

L'image lit les mêmes variables que `.env.example` : `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS` et `POSTGRES_*`. Elles sont fournies à l'exécution (`env_file`), jamais copiées dans l'image.

- `POSTGRES_HOST` vaut `localhost` dans le `.env` de développement (Django lancé sur le poste). Dans Docker, la base est le service `db` : le compose doit forcer `POSTGRES_HOST=db`.
- `DJANGO_ALLOWED_HOSTS` doit contenir `127.0.0.1`, sinon le healthcheck reçoit une erreur 400 et le conteneur passe `unhealthy`.
- Les fichiers statiques (admin Django, Swagger) sont générés au build par `collectstatic` dans `STATIC_ROOT` et servis par Gunicorn grâce à WhiteNoise. Pas besoin de volume partagé avec Nginx.

## Utilisation dans Docker Compose

```yaml
# docker-compose.yml (développement)
services:
  backend:
    build: { context: ./backend, target: dev }
    volumes: ["./backend:/app"]          # rechargement à chaud
  frontend:
    build: { context: ./frontend, target: dev }
    volumes: ["./frontend:/app", "/app/node_modules"]

# docker-compose.prod.yml (production)
services:
  backend:
    build: { context: ./backend }        # étape runner par défaut
    env_file: .env.prod
    restart: unless-stopped
  frontend:
    build:
      context: ./frontend
      args:
        VITE_AZURE_CLIENT_ID: ${VITE_AZURE_CLIENT_ID}
        VITE_AZURE_TENANT_ID: ${VITE_AZURE_TENANT_ID}
    restart: unless-stopped
```

Le reverse proxy pointe vers `backend:8000` pour `/api` et `frontend:8080` pour `/`.

## Tester en local

```bash
# 1. Construire les images de production
docker build -t tm-backend ./backend
docker build -t tm-frontend ./frontend

# 2. Vérifier la taille et l'utilisateur (non-root attendu)
docker images | grep tm-
docker run --rm tm-backend id          # attendu : uid=10001
docker run --rm tm-frontend id         # attendu : uid=101(nginx)

# 3. Frontend : sonde de santé
docker run --rm -d -p 8080:8080 --name tm-front tm-frontend
curl -i http://localhost:8080/healthz  # attendu : 200 ok
docker stop tm-front

# 4. Backend avec la base du compose
docker compose up -d db
net=$(docker network ls --filter name=_default --format "{{.Name}}")
docker run --rm --network $net --env-file .env -e POSTGRES_HOST=db tm-backend python manage.py migrate
docker run -d --name tm-back --network $net -p 8000:8000 --env-file .env -e POSTGRES_HOST=db tm-backend
sleep 35
curl -i http://localhost:8000/api/v1/health                 # attendu : 200
curl -I http://localhost:8000/static/admin/css/base.css     # attendu : 200 (WhiteNoise)
docker ps                                                   # attendu : tm-back (healthy)
docker rm -f tm-back && docker compose down

# 5. Scanner les vulnérabilités, comme la CI
trivy image --severity HIGH,CRITICAL --ignore-unfixed tm-backend
trivy image --severity HIGH,CRITICAL --ignore-unfixed tm-frontend
```

## Versions des images de base

Elles sont fixées par `ARG` en tête de chaque Dockerfile (`PYTHON_VERSION`, `NODE_VERSION`, `NGINX_IMAGE`). Dependabot proposera les mises à jour chaque semaine.
