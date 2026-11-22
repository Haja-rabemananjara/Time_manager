# Tests de charge des pointages (ticket #112)

## 1. Objectif

Vérifier l'absence de doublon, de perte et d'erreur 5xx lors de pointages simultanés.

## 2. Prérequis

- Docker lancé (`docker compose up -d`).
- Backend joignable sur http://localhost:8000/api/v1/health.
- Données de démo chargées, avec la liste des comptes pour Locust :

```
cd backend && python manage.py seed_demo --reset --accounts-file loadtests/accounts.txt
```

Les scénarios lisent `backend/loadtests/accounts.txt`, une adresse par ligne. Ils ne
devinent plus les adresses : au-delà des comptes scénarisés, l'adresse d'un employé
contient son profil, qui sort d'un tirage pondéré que Locust ne peut pas rejouer sans
Django. Le mot de passe vient de `DEMO_PASSWORD`, jamais du code.

- Pour `ClockOnlyUser` seulement, préparer les jetons juste avant le run, car les
  refresh sont consommés :

```
docker run --rm --network t-dev-700-par-7-1-time_manager-73_default \
  -v "$PWD/backend/loadtests:/mnt/loadtests" \
  -e DEMO_PASSWORD="$DEMO_PASSWORD" -e LOADTEST_HOST=http://nginx \
  --entrypoint python locustio/locust:2.37.0 /mnt/loadtests/locustfile.py
```

## 3. Scénarios et commandes

Toutes les commandes partent de la racine du dépôt. Le préfixe commun :

```
DOCKER="docker run --rm --network t-dev-700-par-7-1-time_manager-73_default \
  -v $PWD/backend/loadtests:/mnt/loadtests \
  -e DEMO_PASSWORD=$DEMO_PASSWORD locustio/locust:2.37.0 \
  -f /mnt/loadtests/locustfile.py --headless --host http://nginx"
```

Anti-doublon :

```
$DOCKER AntiDoublonUser -u 100 -r 100 -t 30s --csv /mnt/loadtests/resultats_antidoublon
```

Rush pic (avec login) :

```
$DOCKER ClockUser -u 600 -r 60 -t 120s --csv /mnt/loadtests/resultats_rush_pic
```

Rush étendu :

```
$DOCKER ClockUser -u 2000 -r 3.33 -t 15m --csv /mnt/loadtests/resultats_rush_etendu
```

Rush sans login :

```
$DOCKER ClockOnlyUser -u 600 -r 60 -t 120s --csv /mnt/loadtests/resultats_rush_sans_login
```

Lecture sous charge :

```
$DOCKER BrowsingUser -u 600 -r 60 -t 120s --csv /mnt/loadtests/resultats_lecture
```

## 4. Résultats du 20 octobre 2026

Mesures prises **avant** deux changements qui portent sur ce que ces runs mesurent :
le cache du rate limiting est passé de `LocMemCache` à Redis (H7), et le lot B a
divisé par 40 le nombre de requêtes SQL des rapports. Elles restent la référence
tant qu'un nouveau run ne les remplace pas, mais elles ne décrivent plus la stack
actuelle.

- **Anti-doublon** : `POST /clocks/in (doublon)` : 251 requêtes, 38 échecs 429 (15,14 %), médiane 1400 ms, p95 5500 ms. 0 utilisateur avec plus d'un pointage ouvert.
- **Rush pic** : `POST /clocks/in` : 355 requêtes, 51 échecs 429, médiane 2100 ms, p95 24000 ms. Login : 203 réussis sur 600, médiane 84 s. 0 utilisateur avec plus d'un pointage ouvert.
- **Rush étendu** : `POST /clocks/in` : 25011 requêtes, 2128 échecs (829 429, 1299 RemoteDisconnected), médiane 20 s, p95 113 s. Login : 2013 requêtes, 22 RemoteDisconnected, médiane 56 s, p95 321 s. 0 utilisateur avec plus d'un pointage ouvert (vérification de fin de série).
- **Rush sans login** : 634 requêtes, 0 échec, médiane 5,4 s, p95 12 s. 0 utilisateur avec plus d'un pointage ouvert.
- **Création sans charge** : médiane 0,254 s, p95 0,274 s sur 100 comptes, tous en 201.

## 5. Interprétation

- Les 429 viennent du rate limit par utilisateur (10 pointages par minute, `backend/apps/clocks/ratelimit.py`). **Au 20 octobre**, le cache était `LocMemCache`, donc le compteur était par worker et les 429 n'étaient pas une mesure exacte. Redis a réglé ça : le prochain run donnera un chiffre exploitable.
- Un pointage renvoyé en 200 est un pointage déjà ouvert (chemin idempotent), pas une création. Les latences de la plupart des runs concernent ce chemin.
- Les `RemoteDisconnected` viennent de workers gunicorn tués par `WORKER TIMEOUT` (timeout 30 s, 17 workers `gthread` sur 8 CPU). Aucune réponse 5xx n'a été écrite.
- Le hachage Argon2 coûte environ 0,2 s par login seul. Ce n'est pas la seule cause : le rush sans login a aussi un p95 de 12 s.
- Objectif p95 < 500 ms : tenu sans charge, non tenu sous charge.
- `CONN_MAX_AGE` n'est pas défini (nouvelle connexion PostgreSQL par requête) : cause plausible, non vérifiée.

## 6. Limites

- Un seul essai par scénario.
- Environnement local Docker sous Windows/WSL2.
- Pas de run de référence.
- Sortie console tronquée sur certains runs.
- Le rush étendu n'a pas de vérification de doublon séparée.

## 7. Suite

- Refaire les quatre scénarios sur la stack actuelle : les 429 deviennent mesurables, et le lot B doit se voir sur les latences.
- Décision sur `CONN_MAX_AGE` et les réglages gunicorn, puis nouveaux runs.
- `BrowsingUser` n'a pas encore de run. Un scénario manager sur `/reports/global/` reste à écrire : c'est là que le lot B a le plus gagné, et aucun test de charge ne le couvre.
