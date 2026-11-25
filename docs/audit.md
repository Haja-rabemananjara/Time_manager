# Journal d'audit

Le journal (`apps.audit.AuditLog`) garde la trace des actions sensibles : qui (`actor`),
quoi (`action`), sur quelle entité (`entity_type`, `entity_id`), quand (`occurred_at`) et un
court `details`. Il est consultable par les administrateurs uniquement : `GET /api/v1/audit`
(filtres `from`, `to`, `actor`, `action`).

## Écrire dans le journal

Un seul point d'entrée : `apps.audit.services.record(actor=, action=, entity_type=, entity_id=, details=)`.

- L'appel se fait **depuis la couche service**, avec l'acteur passé en argument. Pas de signaux
  `post_save` / `pre_delete`.
- `actor=None` désigne une action du système (par exemple l'anonymisation automatique).
- `record` valide le contenu avant d'écrire : action connue, `entity_type` connu, et chaque clé de
  `details` doit figurer dans la **liste blanche** de son `entity_type`
  (`ALLOWED_DETAILS`). Une clé inconnue lève `AuditPayloadError`.
- Aucun diff brut : une valeur qui est un dictionnaire, ou une liste de dictionnaires/listes,
  est refusée. On journalise des identifiants, des dates, des libellés et des **noms** de champs
  modifiés, jamais leur contenu.
- Clés interdites, même si quelqu'un les ajoutait à la liste blanche : toute clé contenant
  `password`, `email`, `phone`, `reason` ou `hash`.

| `entity_type` | clés autorisées |
|---|---|
| `User` | `role`, `from`, `to`, `is_active`, `fields` |
| `WorkContract` | `user`, `weekly_hours`, `start_date` |
| `Team` | `manager`, `from`, `to`, `user`, `change`, `fields` |
| `Absence` | `user`, `change`, `start_date`, `end_date` |
| `Schedule`, `ScheduleTemplate` | `user`, `change` |

## Actions journalisées

| Action | Déclencheur | `details` |
|---|---|---|
| `user_created` | `create_user` | `role` |
| `user_updated` | `update_user` : changement de `first_name`, `last_name` ou `pole` | `fields` (noms seulement) |
| `user_updated` | activation, ou désactivation hors suppression | `is_active` |
| `user_updated` | nouveau contrat (`WorkContract`) | `user`, `weekly_hours`, `start_date` |
| `user_deleted` | suppression (DELETE sur un utilisateur, ou sur `/users/me/`) | `is_active` |
| `user_anonymized` | anonymisation, y compris le traitement automatique (`actor=None`, une ligne par compte) | — |
| `role_changed` | changement de rôle | `from`, `to` |
| `team_created` | création d'une équipe | `manager` |
| `team_updated` | changement du nom ou de la description | `fields` |
| `team_deleted` | suppression d'une équipe vide | — |
| `team_manager_reassigned` | changement de manager | `from`, `to` |
| `team_membership_changed` | ajout ou retrait d'un membre | `user`, `change` |
| `absence_changed` | création, modification, suppression d'une absence | `user`, `change`, `start_date`, `end_date` (jamais le motif) |
| `schedule_changed` | création d'un créneau ; modification ou suppression **par un tiers** ; décision de télétravail | `user`, `change` |

Le téléphone et l'e-mail d'un utilisateur ne sont jamais journalisés : une modification de ces
seuls champs ne produit aucune ligne.

Une suppression d'équipe refusée (équipe encore composée de membres actifs) ne laisse aucune
ligne : le journal décrit ce qui s'est passé, pas ce qui a été tenté.

### Créneaux

La modification et la suppression d'un créneau ne sont journalisées que si l'acteur n'est pas
le propriétaire du créneau. Déplacer un créneau vers quelqu'un d'autre, ou récupérer celui d'un
autre, compte comme une action de tiers. La création reste toujours journalisée.

### Hors périmètre

- Le pointage lui-même (`clock_in`, `clock_out`).
- La création de créneaux en masse par le planificateur.
- **Correction ou ajout manuel d'un pointage : non journalisé, car la fonctionnalité n'existe pas
  encore.** Le modèle `CorrectionRequest` existe, mais `apps/corrections` n'a ni service ni vue.
  Quand elle sera développée, ses services devront appeler `record(...)` (l'action
  `correction_decided` existe déjà dans `AuditLog.Action`) et ajouter leur `entity_type` à
  `ALLOWED_DETAILS`.

## Filtering

`GET /api/v1/audit?action=` filtre sur la valeur **interne** de l'action, en minuscules : par
exemple `?action=role_changed`, et non `?action=ROLE_CHANGED`.

- Une valeur inconnue (y compris la bonne action écrite en majuscules) renvoie `400`.
- Les valeurs valides sont celles de `AuditLog.Action` (`apps/audit/models.py`).

## Ajout seul

Le verrou est posé au niveau du modèle :

- `AuditLog.save()` lève `AuditLogImmutableError` sur une ligne déjà enregistrée.
- `AuditLog.delete()` lève `AuditLogImmutableError`.
- `AuditLog.objects.update(...)` et `.delete()` (donc aussi sur un `QuerySet` filtré) lèvent
  `AuditLogImmutableError`.
- `actor` est en `on_delete=PROTECT` : un utilisateur qui a des lignes ne peut pas être supprimé
  (il est désactivé ou anonymisé, jamais effacé).

**Limite connue.** Ce verrou ne protège que le passage par l'ORM de Django. Une requête SQL
directe (`psql`, un script qui utilise un curseur, `QuerySet._raw_delete`) peut encore modifier ou
vider la table. Se protéger de cela demande une mesure côté base (droits PostgreSQL restreints
pour le compte applicatif, trigger interdisant `UPDATE`/`DELETE`), non retenue ici.

### Données de démonstration

`seed_demo` n'écrit rien dans le journal. `seed_demo --reset` ne l'efface plus : si un compte de
démo figure déjà dans le journal, la commande s'arrête avec un message demandant de recréer la
base de démo (`docker compose down -v`, puis `migrate` et `seed_demo`).

## Conservation

**Les lignes sont conservées indéfiniment : rien n'est purgé.** Cette décision reste à valider
par l'équipe : le principe de minimisation du RGPD demande de fixer une durée de conservation, et
une purge devra alors être pensée avec le verrou d'ajout seul (par exemple une tâche dédiée,
tracée, ou le partitionnement de la table).

## Index

- `(entity_type, entity_id)` : historique d'une entité.
- `(actor, occurred_at)` : historique d'un acteur, filtre `?actor=` de l'API.

## Vérifications

```bash
cd backend
pytest --cov --cov-fail-under=100
python manage.py makemigrations --check
python manage.py spectacular --file schema.yml --validate --fail-on-warn   # schema.yml est ignoré par git
```
