# Tests de charge des pointages (ticket #112)

## 1. Objectif et critère de réussite

Vérifier l'absence de doublon, de perte et d'erreur 5xx lors de pointages simultanés.

Un scénario est réussi si **aucune réponse 5xx** n'apparaît et si **aucun utilisateur n'a
deux pointages ouverts** après le run :

```
docker compose exec -e DJANGO_SETTINGS_MODULE=config.settings.dev backend \
  python manage.py shell -c "
from apps.clocks.models import Clock
from django.db.models import Count
print((Clock.objects.filter(status=Clock.Status.ACTIVE, clock_out__isnull=True)
       .values('user').annotate(n=Count('id')).filter(n__gt=1)).count())"
```

Le filtre sur `status=ACTIVE` est indispensable. `clock_out IS NULL` couvre deux
situations sans rapport : un pointage **en cours** et une sortie **oubliée**
(`INCOMPLETE`), que le seed fabrique exprès. Sans le statut, la requête compte des
oublis étalés sur des jours différents et annonce des dizaines de faux doublons.

Les 429 ne sont pas un échec de ce critère : ils prouvent que le rate limit répond. Ils
restent comptés comme `failures` par Locust, qui sort donc en code 1 sur ce scénario.
C'est voulu : les masquer les retirerait du rapport, et c'est la seule mesure du
limiteur qu'on obtienne.

## 2. Prérequis

Locust tourne **depuis l'hôte**, contre le port 80 que nginx publie. Pas de nom de
réseau Docker à maintenir, et le `Host` reste `localhost`, que `DJANGO_ALLOWED_HOSTS`
accepte. Viser `http://nginx` depuis un conteneur donne un 400 DisallowedHost sur
toutes les requêtes, parce que `nginx.conf` transmet le `Host` d'origine.

```
pip install -r backend/requirements/loadtests.txt
docker compose up -d
```

Locust est épinglé dans son propre fichier de dépendances, pas dans `base.txt` : il
tire 24 paquets dont Flask et gevent, et `prod.txt` fait `-r base.txt`, donc ils
partiraient dans l'image de production. La version est fixée au `==` et non au `>=`,
parce que des mesures ne se comparent que si l'outil ne change pas entre deux runs.

La stack `tm-local` et la stack de dev `tm-local-dev` sont **deux projets Compose
distincts, avec chacun son volume `pg_data`**. Un `manage.py` lancé depuis le venv
parle à la base du dev, pas à celle que nginx sert. Le seed doit donc tourner dans le
conteneur :

```
docker compose exec backend python manage.py seed_demo --reset --accounts-file /tmp/accounts.txt
docker compose cp backend:/tmp/accounts.txt backend/loadtests/accounts.txt
```

Les scénarios lisent `backend/loadtests/accounts.txt`, une adresse par ligne. Ils ne
devinent plus les adresses : au-delà des comptes scénarisés, l'adresse d'un employé
contient son profil, qui sort d'un tirage pondéré que Locust ne peut pas rejouer sans
Django. Le mot de passe vient de `DEMO_PASSWORD`, jamais du code.

Pour `ClockOnlyUser` seulement, préparer les jetons juste avant le run, car les refresh
sont consommés :

```
DEMO_PASSWORD="..." python backend/loadtests/locustfile.py
```

## 3. Scénarios et commandes

Depuis la racine du dépôt, avec `DEMO_PASSWORD` exporté. Préfixe commun :

```
LOCUST="locust -f backend/loadtests/locustfile.py --headless --host http://localhost"
```

Anti-doublon :

```
$LOCUST AntiDoublonUser -u 100 -r 100 -t 30s --csv backend/loadtests/resultats_antidoublon
```

Rush pic (avec login) :

```
$LOCUST ClockUser -u 600 -r 60 -t 120s --csv backend/loadtests/resultats_rush_pic
```

Rush étendu :

```
$LOCUST ClockUser -u 2000 -r 3.33 -t 15m --csv backend/loadtests/resultats_rush_etendu
```

Rush sans login :

```
$LOCUST ClockOnlyUser -u 600 -r 60 -t 120s --csv backend/loadtests/resultats_rush_sans_login
```

Lecture sous charge :

```
$LOCUST BrowsingUser -u 600 -r 60 -t 120s --csv backend/loadtests/resultats_lecture
```

Locust partage le CPU avec la stack, comme c'était déjà le cas pour les runs
d'octobre. À garder en tête en lisant les latences.

## 4. Résultats du 20 octobre 2026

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

## 4 bis. Run du 22 novembre 2026, scénario anti-doublon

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

## 5. Interprétation

- Les 429 viennent du rate limit par utilisateur (10 pointages par minute, `backend/apps/clocks/ratelimit.py`). **Au 20 octobre**, le cache était `LocMemCache`, donc le compteur était par worker et les 429 n'étaient pas une mesure exacte. Redis a réglé ça : le prochain run donnera un chiffre exploitable.
- Un pointage renvoyé en 200 est un pointage déjà ouvert (chemin idempotent), pas une création. Les latences de la plupart des runs concernent ce chemin.
- Les `RemoteDisconnected` viennent de workers gunicorn tués par `WORKER TIMEOUT` (timeout 30 s, 17 workers `gthread` sur 8 CPU). Aucune réponse 5xx n'a été écrite.
- Le hachage Argon2 coûte environ 0,2 s par login seul. Ce n'est pas la seule cause : le rush sans login a aussi un p95 de 12 s.
- Objectif p95 < 500 ms : tenu sans charge, non tenu sous charge.
- `CONN_MAX_AGE` **est** défini, à `0`, dans `config/settings/prod.py`, avec `DISABLE_SERVER_SIDE_CURSORS = True`. C'est le couple que la documentation Django prescrit devant **PgBouncer** en mode transaction : une connexion neuve par requête est alors voulue, le pooling étant délégué. Mais PgBouncer n'est pas dans `docker-compose.yml`. Les runs d'octobre ont donc payé le coût de ce choix sans en avoir le bénéfice. Ce n'est pas une hypothèse à vérifier, c'est une configuration à trancher.
- `dev.py` met `CONN_MAX_AGE: 60` et `prod.py` `0`. Les tests locaux tournent avec des connexions persistantes, la stack sans : deux comportements pour le même code.

## 6. Limites

- Un seul essai par scénario.
- Environnement local Docker sous Windows/WSL2.
- Pas de run de référence.
- Sortie console tronquée sur certains runs.
- Le rush étendu n'a pas de vérification de doublon séparée.

## 7. Suite

- Refaire les quatre scénarios sur la stack actuelle : les 429 deviennent mesurables, et le lot B doit se voir sur les latences.
- Trancher le pooling avant de conclure quoi que ce soit sur les latences : soit PgBouncer entre dans la stack locale et on mesure ce que la production fera, soit on mesure avec `CONN_MAX_AGE > 0` en sachant qu'on mesure autre chose. En l'état, le chiffre ne correspond à aucune des deux cibles. Les réglages gunicorn (timeout 30 s, 17 workers `gthread`) viennent après.
- `BrowsingUser` n'a pas encore de run. Un scénario manager sur `/reports/global/` reste à écrire : c'est là que le lot B a le plus gagné, et aucun test de charge ne le couvre.
