# Matrice des rôles

Les droits sont vérifiés par l'API, à chaque requête. L'interface masque les
boutons inutiles, mais ce n'est jamais elle qui protège.

La version exécutable de ce tableau est `backend/tests/test_permissions_matrix.py` :
chaque route y est appelée avec chaque rôle. Une route ajoutée sans sa ligne fait
échouer la CI.

## Qui peut faire quoi

« Son équipe » : les membres actuels des équipes que le manager dirige.

| Domaine | Employé | Manager | Administrateur |
| --- | --- | --- | --- |
| Son compte, ses pointages, ses notifications, ses appareils | Oui | Oui | Oui |
| Voir un utilisateur | Lui-même | Lui-même et son équipe | Tous |
| Créer un utilisateur | Non | Employé seulement | Tous les rôles |
| Modifier un utilisateur | Lui-même | Son équipe, sauf rôle et activation | Tous |
| Désactiver un compte, importer un CSV | Non | Non | Oui |
| Changer un rôle | Non | Non | Oui, sauf le sien |
| Voir les contrats | Les siens | Les siens et son équipe | Tous |
| Créer un contrat | Non | Non | Oui |
| Voir une équipe | Les siennes | Celles qu'il dirige | Toutes |
| Créer ou supprimer une équipe, changer son manager | Non | Non | Oui |
| Renommer une équipe, gérer ses membres | Non | Celles qu'il dirige | Toutes |
| Planning, semaine type et absences : voir | Les siens | Les siens et son équipe | Tous |
| Planning, semaine type et absences : modifier | Non | Son équipe, jamais les siens | Tous |
| Demander un jour de télétravail | Pour lui-même | Pour lui-même | Non concerné |
| Valider un télétravail | Non | Son équipe, jamais le sien | Oui |
| Demander une correction de pointage | Pour lui-même | Pour lui-même | Pour lui-même |
| Décider d'une correction | Non | Son équipe, jamais la sienne | Toutes, sauf la sienne |
| Rapports et KPI | Les siens | Les siens et son équipe | Tous |
| Comparaison d'équipes, exports, assistant | Non | Son équipe | Tous |
| Envoyer un avis | Oui | Oui | Oui |
| Lire les avis, journal d'audit | Non | Non | Oui |

## Réponses de l'API

| Code | Sens |
| --- | --- |
| 401 | Personne n'est connecté |
| 403 | Connecté, mais ce rôle n'a pas ce droit |
| 404 | L'objet n'est pas visible pour cette personne : on ne confirme pas qu'il existe |

## Routes publiques

Connexion (e-mail, Microsoft), renouvellement du jeton, état de santé et
documentation de l'API. Toutes les autres demandent un compte.

## Ajouter une route

1. Choisir la permission dans la vue (`IsManager`, `IsAdmin` ou `IsAuthenticated`).
2. Limiter les objets visibles dans `get_queryset`.
3. Ajouter une ligne dans `MATRIX`, avec la réponse attendue pour chaque rôle.