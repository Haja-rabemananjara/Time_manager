# Time Manager Docker images

Issue #23: multi-stage Dockerfiles for the backend and the frontend.

## What each image contains

| Image | Stages | Final image | User |
|---|---|---|---|
| `backend/Dockerfile` | `builder` → `dev` → `runner` | Python 3.12 slim + venv + code, served by Gunicorn on port 8000 | `10001`, non-root |
| `frontend/Dockerfile` | `deps` → `dev` → `builder` → `runner` | Non-root Nginx + `dist/` only, port 8080 | `nginx`, non-root |

Without `--target`, Docker builds the last stage, `runner`: this is the production image, used by the CI and the release. The `dev` stage is used by the development `docker-compose.yml`.

## Why these choices

- **Multi-stage**: build tools (pip cache, Node, node_modules) stay in the intermediate stages. The final frontend image does not even contain Node, only the static files and Nginx.
- **Dependencies copied before the code**: the `pip install` / `npm ci` layer stays cached as long as `requirements/` or `package-lock.json` do not change. Editing a line of code reinstalls nothing.
- **Build cache** (`--mount=type=cache`): pip and npm downloads are reused between two builds, without making the image bigger.
- **Non-root everywhere**: the backend runs as UID 10001, without a shell. The code belongs to root: an attacker who took control of the application could not modify it. The frontend uses the official `nginx-unprivileged` variant.
- **Built-in healthchecks**: `docker compose up --wait` and the CI know when each service is really ready.
- **`.dockerignore`**: no `.env`, no `.git`, no `node_modules`, no tests in the images. Smaller, faster, and no secret copied by mistake.

## Configuration

The image reads the same variables as `.env.example`: `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS` and `POSTGRES_*`. They are provided at runtime (`env_file`), never copied into the image.

- `POSTGRES_HOST` is `localhost` in the development `.env` (Django running on the workstation). In Docker, the database is the `db` service: the compose file must force `POSTGRES_HOST=db`.
- `DJANGO_ALLOWED_HOSTS` must contain `127.0.0.1`, otherwise the healthcheck gets a 400 error and the container becomes `unhealthy`.
- Static files (Django admin, Swagger) are generated at build time by `collectstatic` into `STATIC_ROOT` and served by Gunicorn thanks to WhiteNoise. No volume shared with Nginx is needed.

## Use in Docker Compose

```yaml
# docker-compose.yml (development)
services:
  backend:
    build: { context: ./backend, target: dev }
    volumes: ["./backend:/app"]          # hot reload
  frontend:
    build: { context: ./frontend, target: dev }
    volumes: ["./frontend:/app", "/app/node_modules"]

# docker-compose.prod.yml (production)
services:
  backend:
    build: { context: ./backend }        # runner stage by default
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

The reverse proxy points to `backend:8000` for `/api` and `frontend:8080` for `/`.

## Testing locally

```bash
# 1. Build the production images
docker build -t tm-backend ./backend
docker build -t tm-frontend ./frontend

# 2. Check the size and the user (non-root expected)
docker images | grep tm-
docker run --rm tm-backend id          # expected: uid=10001
docker run --rm tm-frontend id

# 3. Frontend
docker run --rm -d -p 8080:8080 --name tm-front tm-frontend
curl -i http://localhost:8080/healthz  # expected: 200 ok
docker stop tm-front

# 4. Backend
docker compose up -d db
net=$(docker network ls --filter name=_default --format "{{.Name}}")
docker run --rm --network $net --env-file .env -e POSTGRES_HOST=db tm-backend python manage.py migrate
docker run -d --name tm-back --network $net -p 8000:8000 --env-file .env -e POSTGRES_HOST=db tm-backend
sleep 35
curl -i http://localhost:8000/api/v1/health
curl -I http://localhost:8000/static/admin/css/base.css
docker ps
docker rm -f tm-back && docker compose down

# 5. Vulnerability scan
trivy image --severity HIGH,CRITICAL --ignore-unfixed tm-backend
trivy image --severity HIGH,CRITICAL --ignore-unfixed tm-frontend
```

## Base image versions

They are pinned by `ARG` at the top of each Dockerfile (`PYTHON_VERSION`, `NODE_VERSION`, `NGINX_IMAGE`). Dependabot will suggest updates every week.