# Personal data: access, retention and anonymization

> **Retention periods must be approved by the DPO or a lawyer before going to production.**
> This table describes what the application does. It is not legal advice.

## Right of access

Anyone can ask for a copy of their data ([GDPR, article
15](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3#Article15)).
The answer is due within one month; here it takes one click:

- **The person**, in "Mon profil", "Mes données".
- **An administrator**, in "Utilisateurs", "Exporter les données", also for
  someone who left. Check who is asking before you send the file.

Managers cannot export the data of their team: the file holds the absence reasons.

The ZIP file has one CSV file per subject (account, contracts, teams, clocks,
corrections, schedule, absences, leave requests, notifications, devices,
feedback), the imported pictures, and a "LISEZ-MOI" that explains them. Left out:
passwords and two-step sign-in keys, data about colleagues (the text of a
notification can name one), and the audit log. Each export is written to the
audit log. Once an account is anonymized, its name can no longer be found.

The columns are listed in `backend/apps/users/personal_data.py`. When you add
personal data to a model, add it there too.

## When an employee leaves

1. **Immediately**, when the account is deactivated or deleted: access is
   cut off, devices are logged out, phone number, photo and wallpaper are erased.
2. **During the retention period** (5 years by default): the name stays linked
   to the hours. The employer must be able to show them during an inspection or
   a dispute.
3. **Afterwards**, at night: the account is anonymized. This cannot be undone.

## Data by data

| Data | After anonymization | Why |
| --- | --- | --- |
| Name, email, Microsoft identifier | Erased | They identify the person |
| Clocks, contracts, schedules | Kept without a name | Statistics and team totals |
| IP address and clock justification | Erased | They identify the person or reveal private life |
| Reason and comment of a correction | Erased | Free text |
| Sick leave, family leave | Become "Other" | Health and family life |
| Comment on a leave request | Erased | Free text |
| Feedback sent | Kept without an author | It is about the application |
| Notifications, devices | Deleted | No longer useful |
| Audit log | Kept | Contains only identifiers, never names |

Everyone's notifications are deleted after the same period: managers'
notifications mention names.

## Retention period

Setting `anonymize_after_years`: 5 years by default, between 1 and 5 years. The
database rejects any other value.

| Reference | Period | Source |
| --- | --- | --- |
| Working time records, kept available for the labour inspectorate | 1 year | French Labour Code, art. D3171-16 |
| Annual days-based working arrangement | 3 years | French Labour Code, art. D3171-16 |
| Working time tracking and absence reasons, after departure | 5 years at most | [CNIL](https://www.cnil.fr/fr/lacces-aux-locaux-et-le-controle-des-horaires-sur-le-lieu-de-travail) |

## Questions for the DPO

- Is 5 years suitable, or should it be shorter?
- Should absence reasons disappear earlier than the name?
- Do database backups follow the same period?
- Should an ongoing dispute suspend the anonymization of an account?

## Check without changing anything

```bash
docker compose exec backend python manage.py anonymize_expired_users --dry-run
```
