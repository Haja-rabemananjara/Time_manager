# Conservation et anonymisation des données

> **Durées à valider par le DPO ou un juriste avant la mise en production.**
> Ce tableau décrit ce que fait l'application. Ce n'est pas un avis juridique.

## Le départ d'un salarié

1. **Tout de suite**, à la désactivation ou à la suppression du compte : accès
   coupé, appareils déconnectés, téléphone, photo et fond d'écran effacés.
2. **Pendant la durée de conservation** (5 ans par défaut) : le nom reste lié
   aux heures. L'employeur doit pouvoir les présenter en cas de contrôle ou de
   litige.
3. **Ensuite**, la nuit : le compte est anonymisé. C'est définitif.

## Données par données

| Donnée | Après anonymisation | Pourquoi |
| --- | --- | --- |
| Nom, e-mail, identifiant Microsoft | Effacés | Identifient la personne |
| Pointages, contrats, plannings | Gardés sans nom | Statistiques et totaux d'équipe |
| Adresse IP et justification d'un pointage | Effacées | Identifient ou racontent la vie privée |
| Motif et commentaire d'une correction | Effacés | Texte libre |
| Arrêt maladie, congé familial | Deviennent « Autre » | Santé et vie familiale |
| Avis envoyés | Gardés sans auteur | Parlent de l'application |
| Notifications, appareils | Supprimés | Plus d'utilité |
| Journal d'audit | Gardé | Ne contient que des identifiants, jamais de nom |

Les notifications de tout le monde sont supprimées après la même durée : celles
des managers citent des noms.

## Durée

Réglage `anonymize_after_years` : 5 ans par défaut, entre 1 et 5 ans. La base
de données refuse une autre valeur.

| Repère | Durée | Source |
| --- | --- | --- |
| Décompte du temps de travail, à tenir à disposition de l'inspection | 1 an | Code du travail, art. D3171-16 |
| Forfait en jours | 3 ans | Code du travail, art. D3171-16 |
| Suivi du temps de travail et motifs d'absence, après le départ | 5 ans au plus | [CNIL](https://www.cnil.fr/fr/lacces-aux-locaux-et-le-controle-des-horaires-sur-le-lieu-de-travail) |

## Questions pour le DPO

- La durée de 5 ans convient-elle, ou faut-il la réduire ?
- Les motifs d'absence doivent-ils disparaître plus tôt que le nom ?
- Les sauvegardes de la base suivent-elles la même durée ?
- Un litige en cours doit-il suspendre l'anonymisation d'un compte ?

## Vérifier sans rien modifier

```bash
docker compose exec backend python manage.py anonymize_expired_users --dry-run
```