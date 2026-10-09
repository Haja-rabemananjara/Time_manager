# syntax=docker/dockerfile:1
# Frontend Time Manager : React + Vite, servi en statique par Nginx (issue #23).
#
# Quatre étapes :
#   deps     installe node_modules (couche mise en cache)
#   dev      serveur Vite avec rechargement (docker-compose.yml, target: dev)
#   builder  produit dist/ avec npm run build
#   runner   image finale : seulement dist/ + Nginx, sans Node ni node_modules
#
# Sans --target, c'est l'étape runner qui est construite (CI, release, prod).

ARG NODE_VERSION=22
# Variante officielle de Nginx qui tourne en utilisateur non-root, sur le port 8080.
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.29-alpine

# -----------------------------------------------------------------------------
# 1. deps : dépendances npm
# -----------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS deps

WORKDIR /app

# package.json et le lockfile seuls : couche en cache tant qu'ils ne changent pas.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

# -----------------------------------------------------------------------------
# 2. dev : serveur Vite
# -----------------------------------------------------------------------------
FROM deps AS dev

# Le code est monté en volume par docker-compose.yml.
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# -----------------------------------------------------------------------------
# 3. builder : build de production
# -----------------------------------------------------------------------------
FROM deps AS builder

# Les variables VITE_* sont figées dans le JavaScript au moment du build.
# Elles sont publiques par nature : jamais de secret ici.
# En production, l'API est derrière le même Nginx : chemin relatif /api.
ARG VITE_API_URL=/api
ARG VITE_AZURE_CLIENT_ID=""
ARG VITE_AZURE_TENANT_ID=""
ENV VITE_API_URL=${VITE_API_URL} \
    VITE_AZURE_CLIENT_ID=${VITE_AZURE_CLIENT_ID} \
    VITE_AZURE_TENANT_ID=${VITE_AZURE_TENANT_ID}

COPY . .
RUN npm run build

# -----------------------------------------------------------------------------
# 4. runner : Nginx non-root avec uniquement le build
# -----------------------------------------------------------------------------
FROM ${NGINX_IMAGE} AS runner

COPY nginx.conf /etc/nginx/conf.d/default.conf
# Fichiers en lecture seule pour l'utilisateur nginx.
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
