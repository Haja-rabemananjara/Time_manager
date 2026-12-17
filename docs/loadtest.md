# Tests de charge des pointages (tickets #112 et #74)

## 1. Objectifs

Trois scénarios, définis par le ticket #74 :

| Scénario | Commande | Charge |
|---|---|---|
| Rush pic | `run.sh pic` | 600 utilisateurs se connectent et pointent en 10 s |
| Rush étendu | `run.sh etendu` | 4000 utilisateurs pointent en 10 min |
| Anti-doublon | `run.sh doublon` | 100 utilisateurs envoient chacun 5 `POST /clocks/in` en 1 s |

Un run est réussi si :

- le **p95 de `POST /clocks/in` reste sous 500 ms** ;
- **aucune réponse 5xx** ni connexion coupée par le serveur ;
- **aucun pointage en double** : au plus un 201 par utilisateur côté Locust, et
  `check_open_clocks` ne trouve personne avec deux pointages depuis le début du run.

Le locustfile vérifie les deux premiers points et sort en code 1 sinon. Le login est
mesuré mais pas tenu aux 500 ms : Argon2 coûte environ 0,15 s de calcul par connexion,
exprès.

Le doublon est aussi empêché par la base : la contrainte `clock_one_open_per_user`
refuse un second pointage ouvert, et le service renvoie alors le pointage existant en
200. Le test vérifie que ça tient sous la concurrence.

## 2. Lancer un scénario

Depuis la racine du dépôt, avec `DEMO_PASSWORD` dans `.env` :

```
sh backend/loadtests/run.sh doublon     # ou pic, ou etendu
```

Le script :

1. démarre la stack avec `docker-compose.loadtest.yml`, sous le projet **`tm-loadtest`** :
   sa propre base, aucun port publié. La stack de `http://localhost` n'est ni
   reconstruite ni réensemencée ;
2. place **PgBouncer** entre Django et PostgreSQL, comme `docker-compose.prod.yml`.
   `prod.py` ouvre une connexion par requête (`CONN_MAX_AGE = 0`) parce que le pooling
   est confié à PgBouncer : mesurer sans lui ne mesurerait ni le local ni la production ;
3. recrée 4300 comptes de démo (`seed_demo --reset --weeks 1`), soit un peu plus de
   4000 employés. Le seed passe par `dev.py` et parle à PostgreSQL directement, la
   charge passe par `prod.py`, gunicorn et PgBouncer ;
4. lance Locust dans un conteneur, contre `http://nginx` ;
5. vérifie la base avec `python manage.py check_open_clocks --since <début du run>`.

Résultats : `backend/loadtests/results/<scénario>_stats.csv` et `<scénario>.html`.
Pour tout supprimer ensuite :

```
docker compose -p tm-loadtest -f docker-compose.yml -f docker-compose.loadtest.yml \
  --profile loadtest down -v
```

Le mot de passe n'apparaît nulle part : il vient de `.env`, et le script retire de sa
sortie la ligne où `seed_demo` l'affiche.

### Depuis GitHub

Le workflow **Load test** (onglet Actions, *Run workflow*) lance un scénario, ou les
trois, sur le runner self-hosted. Il fabrique un `.env` jetable aux valeurs aléatoires,
sans aucun secret, publie les CSV et le rapport HTML en artefact et un tableau dans le
résumé du run, puis supprime la stack.

## 3. Résultats du 17 décembre 2026

Locust 2.47.0, stack `tm-loadtest` (`prod.py`, gunicorn 17 workers `gthread` × 4
threads, PgBouncer en mode transaction, Redis), poste Windows 11, Docker Desktop
(WSL2, 8 CPU, 6,7 Go).

| Scénario | Pointages | 5xx | Doublons | Pointage p50 / p95 | Login p50 / p95 |
|---|---|---|---|---|---|
| Anti-doublon (100 × 5) | 500, dont 100 créés | 0 | **0** | 4,9 s / 6,9 s | 11 s / 13 s |
| Rush pic (600 en 10 s) | 600 | 0 | **0** | 10 s / 33 s | 29 s / 47 s |
| Rush étendu (4000 en 10 min) | 4083 ¹ | 0 | **0** | 5,6 s / 40 s | 8,5 s / 44 s |

¹ Locust remplaçait les utilisateurs partis : 83 de plus que prévu. Corrigé depuis, le
locustfile s'arrête à `-u` comptes.

- **Aucune erreur 5xx, aucune connexion coupée, aucun doublon.** Objectifs tenus.
- **p95 < 500 ms : non tenu.** Le chiffre ne mesure pas l'application, voir ci-dessous.

### Pourquoi les latences ne sont pas celles de l'application

- Sans charge, un pointage prend **20 à 40 ms** par HTTP, et 36 ms dans Django pour
  5 requêtes SQL. Une connexion prend 0,2 s, dont 0,15 s d'Argon2.
- Sur ce poste, même `GET /api/v1/health`, qui ne touche ni la base ni le cache,
  plafonne à **109 requêtes/s** avec un p95 de 1,3 s à 40 requêtes simultanées.
- La VM Docker avait une **charge moyenne de 9 sur 8 CPU au repos**, avant tout test :
  d'autres conteneurs sans rapport avec le projet tournaient (l'un à 72 % de CPU), plus
  la stack locale et une base de dev.
- Huit vérifications Argon2 en parallèle ont pris 0,15 s dans un essai et 3,3 s dans un
  autre, à quelques minutes d'écart : les mesures de latence de ce poste ne sont pas
  reproductibles.

Le rush étendu le montre bien : 6,7 arrivées par seconde, soit environ 1 CPU de
hachage, ont suffi à faire monter le p95 à 40 s.

### Ce qui reste à mesurer

Le chiffre de latence est à prendre sur une machine dédiée : le workflow **Load test**
sur le runner self-hosted, ou la VM de démo hors heures d'usage. Même sur une machine
libre, 600 connexions en 10 s demandent 600 × 0,15 s = 90 s de CPU, soit au moins
11 s sur 8 cœurs : le **login du rush pic ne peut pas tenir 500 ms** sans affaiblir
Argon2, ce qu'on ne fera pas. L'objectif s'applique au pointage, une fois connecté.

## 4. Historique

Mesures prises avant la stack `tm-loadtest` : sans PgBouncer, sur la base de la stack
locale, avec l'ancien locustfile (les utilisateurs pointaient en boucle et touchaient
le rate limit de 10 pointages par minute, d'où les 429).

### 20 octobre 2026

Mesures prises **avant** trois changements qui portent sur ce que ces runs mesurent :
le cache du rate limiting est passé de `LocMemCache` à Redis (H7), le lot B a divisé
par 40 le nombre de requêtes SQL des rapports, et Locust est passé de 2.37 à 2.47.
Elles restent la référence tant qu'un nouveau run ne les remplace pas, mais elles ne
décrivent plus la stack actuelle.

- **Anti-doublon** : `POST /clocks/in (doublon)` : 251 requêtes, 38 échecs 429 (15,14 %), médiane 1400 ms, p95 5500 ms. 0 utilisateur avec plus d'un pointage ouvert.
- **Rush pic** : `POST /clocks/in` : 355 requêtes, 51 échecs 429, médiane 2100 ms, p95 24000 ms. Login : 203 réussis sur 600, médiane 84 s. 0 utilisateur avec plus d'un pointage ouvert.
- **Rush étendu** : `POST /clocks/in` : 25011 requêtes, 2128 échecs (829 429, 1299 RemoteDisconnected), médiane 20 s, p95 113 s. Login : 2013 requêtes, 22 RemoteDisconnected, médiane 56 s, p95 321 s. 0 utilisateur avec plus d'un pointage ouvert (vérification de fin de série).
- **Rush sans login** : 634 requêtes, 0 échec, médiane 5,4 s, p95 12 s. 0 utilisateur avec plus d'un pointage ouvert.
- **Création sans charge** : médiane 0,254 s, p95 0,274 s sur 100 comptes, tous en 201.

### 22 novembre 2026, scénario anti-doublon

Locust 2.47.0 depuis l'hôte, 100 utilisateurs apparus en 1 s, 30 s de run, contre la
stack `tm-local` (`prod.py`, gunicorn, Redis, **sans PgBouncer**).

| Requête | Nombre | Échecs | Médiane | p95 | Max |
|---|---|---|---|---|---|
| `POST /auth/login` | 100 | **0** | 11 000 ms | 21 000 ms | 23 364 ms |
| `POST /clocks/in` | 2 117 | 1 201 (429) | 220 ms | 1 500 ms | 16 046 ms |

- **Aucune réponse 5xx.**
- **0 utilisateur avec deux pointages ouverts.** Critère tenu.
- Premier run du fichier consolidé : les cinq causes d'échec de l'ancienne version
  (import `decouple` absent de l'image, domaine faux, format d'adresse faux, `Host`
  refusé par `ALLOWED_HOSTS`, base de données séparée) sont levées.

**Le login est le plafond, et il est en CPU.** 100 connexions en 25 s, soit 4 par
seconde, pour une médiane de 11 s. Argon2 coûte environ 0,2 s de calcul par hachage :
100 hachages lancés ensemble font une vingtaine de secondes de CPU, ce qui est
exactement le maximum observé. Le pointage lui-même n'est pas en cause, sa médiane
reste à 220 ms.

À tempérer : `-r 100` fait arriver les 100 utilisateurs en une seconde. Une arrivée
réelle de 600 personnes s'étale sur des minutes. Le chiffre mesure un pic artificiel,
et ce qu'il révèle est un plafond, pas un temps de réponse quotidien.

**Les 57 % de 429 sont le comportement spécifié**, pas une anomalie : le scénario boucle
sans attente, donc chaque utilisateur a tenté une vingtaine de pointages en 25 s contre
une limite de 10 par minute. À ne pas comparer aux 15,14 % d'octobre : ce run a poussé
2 117 pointages contre 251, soit huit fois plus de charge.

### Interprétation de ces runs

- Les 429 viennent du rate limit par utilisateur (10 pointages par minute, `backend/apps/clocks/ratelimit.py`). **Au 20 octobre**, le cache était `LocMemCache`, donc le compteur était par worker et les 429 n'étaient pas une mesure exacte. Redis a réglé ça : le prochain run donnera un chiffre exploitable.
- Un pointage renvoyé en 200 est un pointage déjà ouvert (chemin idempotent), pas une création. Les latences de la plupart des runs concernent ce chemin.
- Les `RemoteDisconnected` viennent de workers gunicorn tués par `WORKER TIMEOUT` (timeout 30 s, 17 workers `gthread` sur 8 CPU). Aucune réponse 5xx n'a été écrite.
- Le hachage Argon2 coûte environ 0,2 s par login seul. Ce n'est pas la seule cause : le rush sans login a aussi un p95 de 12 s.
- Objectif p95 < 500 ms : tenu sans charge, non tenu sous charge.
- `CONN_MAX_AGE` **est** défini, à `0`, dans `config/settings/prod.py`, avec `DISABLE_SERVER_SIDE_CURSORS = True`. C'est le couple que la documentation Django prescrit devant **PgBouncer** en mode transaction : une connexion neuve par requête est alors voulue, le pooling étant délégué. Mais PgBouncer n'est pas dans `docker-compose.yml`. Les runs d'octobre ont donc payé le coût de ce choix sans en avoir le bénéfice. Ce n'est pas une hypothèse à vérifier, c'est une configuration à trancher.
- `dev.py` met `CONN_MAX_AGE: 60` et `prod.py` `0`. Les tests locaux tournent avec des connexions persistantes, la stack sans : deux comportements pour le même code.

### Limites de ces runs

- Un seul essai par scénario.
- Environnement local Docker sous Windows/WSL2.
- Pas de run de référence.
- Sortie console tronquée sur certains runs.
- Le rush étendu n'a pas de vérification de doublon séparée.

### Suite donnée

- **Pooling tranché** : la stack de test a PgBouncer, comme la production (section 2).
- **Scénarios refaits** selon le ticket #74, chacun sur un seed neuf (section 3). Chaque
  utilisateur pointe une fois (rush) ou cinq fois (anti-doublon) : le rate limit n'entre
  plus dans les chiffres.
- Encore ouverts : `BrowsingUser` n'a pas de run, et un scénario manager sur
  `/reports/global/` reste à écrire.
