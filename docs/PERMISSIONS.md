# Role matrix

Permissions are checked by the API, on every request. The interface hides
useless buttons, but it never provides the protection.

The executable version of this table is `backend/tests/test_permissions_matrix.py`:
every route is called with every role. A route added without its row makes the
CI fail.

## Who can do what

"Their team": the current members of the teams the manager leads.

| Area | Employee | Manager | Administrator |
| --- | --- | --- | --- |
| Their own account, clocks, notifications, devices | Yes | Yes | Yes |
| View a user | Themselves | Themselves and their team | Everyone |
| Create a user | No | Employees only | Every role |
| Edit a user | Themselves | Their team, except role and activation | Everyone |
| Deactivate an account, import a CSV | No | No | Yes |
| Change a role | No | No | Yes, except their own |
| Delete, deactivate or change the role of the last active administrator | No | No | No |
| Download personal data (GDPR right of access) | Their own | Their own | Everyone's |
| View contracts | Their own | Their own and their team's | All |
| Create a contract | No | No | Yes |
| View a team | Their own | The ones they lead | All |
| Create or delete a team, change its manager | No | No | Yes |
| Rename a team, manage its members | No | The ones they lead | All |
| Schedule, weekly template and absences: view | Their own | Their own and their team's | All |
| Schedule, weekly template and absences: edit | No | Their team, never their own | All |
| Request a remote work day | For themselves | For themselves | Not applicable |
| Approve remote work | No | Their team, never their own | Yes |
| Request a leave, withdraw it while pending | For themselves | For themselves | For themselves |
| Decide on a leave request | No | Their team, never their own | All, except their own |
| Request a clock correction | For themselves | For themselves | For themselves |
| Decide on a correction | No | Their team, never their own | All, except their own |
| Anomalies before closing a month, reminder to a manager | No | No | Yes |
| View and change the company settings | No | No | Yes |
| Reports and KPIs | Their own | Their own and their team's | All |
| Monthly statement of hours (PDF) | Their own | Their own and their team's, health and family reasons hidden | All |
| Team comparison, exports, assistant | No | Their team | All |
| Send feedback | Yes | Yes | Yes |
| Read feedback, audit log | No | No | Yes |

## API responses

| Code | Meaning |
| --- | --- |
| 401 | Nobody is logged in |
| 403 | Logged in, but this role does not have this permission |
| 404 | The object is not visible to this person: we do not confirm that it exists |

## Public routes

Login (email, Microsoft), token refresh, health check and API
documentation. Every other route requires an account.

## Adding a route

1. Choose the permission in the view (`IsManager`, `IsAdmin` or `IsAuthenticated`).
2. Limit the visible objects in `get_queryset`.
3. Add a row to `MATRIX`, with the expected response for each role.
