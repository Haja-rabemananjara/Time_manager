# Tests de charge des pointages (ticket #112)

## 1. Objectif

Vérifier l'absence de doublon, de perte et d'erreur 5xx lors de pointages simultanés.

## 2. Prérequis

- Docker lancé (`docker compose up -d`).
- Backend joignable sur http://localhost:8000/api/v1/health.
- Locust installé (`pip install locust`).
- Comptes `loadtest0@primebank.com` à `loadtest599@primebank.com` créés. Le mot de passe est dans `loadtest/locustfile.py`.
- `loadtest/tokens.json` régénéré avant chaque run avec renouvellement, car les refresh sont consommés.

## 3. Scénarios et commandes

Anti-doublon :

```
locust -f loadtest/locustfile.py AntiDoublonUser --host http://localhost:8000 --headless -u 100 -r 100 -t 30s --csv loadtest/resultats_antidoublon
```

Rush pic (avec login) :

```
locust -f loadtest/locustfile.py ClockUser --host http://localhost:8000 --headless -u 600 -r 60 -t 120s --csv loadtest/resultats_rush_pic
```

Rush étendu :

```
locust -f loadtest/locustfile.py ClockUser --host http://localhost:8000 --headless -u 2000 -r 3.33 -t 15m --csv loadtest/resultats_rush_etendu
```

Rush sans login :

```
locust -f loadtest/locustfile.py ClockOnlyUser --host http://localhost:8000 --headless -u 600 -r 60 -t 120s --csv loadtest/resultats_rush_sans_login
```

## 4. Résultats

- **Anti-doublon** : `POST /clocks/in (doublon)` : 251 requêtes, 38 échecs 429 (15,14 %), médiane 1400 ms, p95 5500 ms. 0 utilisateur avec plus d'un pointage ouvert.
- **Rush pic** : `POST /clocks/in` : 355 requêtes, 51 échecs 429, médiane 2100 ms, p95 24000 ms. Login : 203 réussis sur 600, médiane 84 s. 0 utilisateur avec plus d'un pointage ouvert.
- **Rush étendu** : `POST /clocks/in` : 25011 requêtes, 2128 échecs (829 429, 1299 RemoteDisconnected), médiane 20 s, p95 113 s. Login : 2013 requêtes, 22 RemoteDisconnected, médiane 56 s, p95 321 s. 0 utilisateur avec plus d'un pointage ouvert (vérification de fin de série).
- **Rush sans login** : 634 requêtes, 0 échec, médiane 5,4 s, p95 12 s. 0 utilisateur avec plus d'un pointage ouvert.
- **Création sans charge** : médiane 0,254 s, p95 0,274 s sur 100 comptes, tous en 201.

## 5. Interprétation

- Les 429 viennent du rate limit par utilisateur (10 pointages par minute, `backend/apps/clocks/ratelimit.py`). Le cache est `LocMemCache`, donc le compteur est par worker : les 429 ne sont pas une mesure exacte.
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

- Décision sur `CONN_MAX_AGE` et les réglages gunicorn, puis nouveaux runs.
