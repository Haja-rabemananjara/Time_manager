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

## Prérequis dans le code

État vérifié sur `develop` le 9 octobre. Sans les deux premiers points, le build échoue.

**À ajouter avant le premier build**
- [ ] `config/settings/base.py` : `STATIC_ROOT = BASE_DIR / "staticfiles"` (sinon `collectstatic` échoue).
- [ ] `requirements/prod.txt` : `whitenoise`, et dans `MIDDLEWARE`, `"whitenoise.middleware.WhiteNoiseMiddleware"` juste après `SecurityMiddleware`. Sans lui, l'admin Django et Swagger s'affichent sans CSS en production.

**Déjà en place**
- [x] `gunicorn` dans `requirements/prod.txt`, qui inclut `base.txt`.
- [x] `psycopg2-binary` : s'installe sans compilateur, compatible avec l'image slim.
- [x] La route de santé `/api/v1/health`, utilisée par le healthcheck.
- [x] `package-lock.json` commité et `npm run build` qui produit `dist/`.

**Incohérence à régler en équipe**

Les noms de variables ne sont pas les mêmes partout : `.env.example` utilise `DJANGO_SECRET_KEY` et `POSTGRES_*`, alors que `config/settings/prod.py` lit `SECRET_KEY` et `DB_*`. En production, le backend ne trouvera pas ses variables. Il faut choisir un seul jeu de noms.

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

# 2. Vérifier la taille (objectif : backend < 250 Mo, frontend < 60 Mo)
docker images | grep tm-

# 3. Vérifier que les conteneurs ne tournent pas en root
docker run --rm tm-backend id          # attendu : uid=10001
docker run --rm tm-frontend id         # attendu : uid=101(nginx)

# 4. Lancer le frontend et interroger la sonde de santé
docker run --rm -d -p 8080:8080 --name tmf tm-frontend
curl -i http://localhost:8080/healthz  # attendu : 200 ok
docker stop tmf

# 5. Scanner les vulnérabilités, comme la CI
trivy image --severity HIGH,CRITICAL --ignore-unfixed tm-backend
trivy image --severity HIGH,CRITICAL --ignore-unfixed tm-frontend
```

## Versions des images de base

Elles sont fixées par `ARG` en tête de chaque Dockerfile (`PYTHON_VERSION`, `NODE_VERSION`, `NGINX_IMAGE`). Dependabot proposera les mises à jour chaque semaine.
