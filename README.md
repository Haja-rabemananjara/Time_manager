# Time Manager PrimeBank

A full-stack time management application built for **PrimeBank**, a digital bank with 600+ employees across 5 departments (IT, Finance, HR, Operations, Customer Service).

Employees clock in/out and track their hours. Managers supervise teams through KPI dashboards. Admins handle roles and audit trails.

---

[![.github/workflows/ci.yml](https://github.com/EpitechMscProPromo2028/T-DEV-700-PAR-7-1-time_manager-73/actions/workflows/ci.yml/badge.svg)](https://github.com/EpitechMscProPromo2028/T-DEV-700-PAR-7-1-time_manager-73/actions/workflows/ci.yml)

## Architecture

**Monolithic modular** : a single Django backend exposing a REST API, consumed by an independent React SPA, orchestrated by Docker Compose.

```
          Browser
             │ :80
      ┌──────▼──────┐
      │    Nginx    │  reverse proxy
      │ /api -> back│
      │ /*  -> front│
      └──┬───────┬──┘
   ┌─────▼──┐ ┌──▼────────┐
   │ Django │ │ React SPA │
   │  + DRF │ │ Vite build│
   └────┬───┘ └───────────┘
   ┌────▼────┐
   │ Postgres│
   └─────────┘
```

**Why not microservices?** Given the project's scope, a single product with a small team, a monolith is more than enough. One repo, one deployable service, simpler to build, test and debug. Django apps stay isolated via `import-linter` (no cross-app imports), so splitting into services later remains possible without rewriting.

---

## Tech Stack

### Backend

| Technology                | Why                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Python / Django / DRF** | Mature ORM, built-in auth, admin panel, structured project layout, better guardrails for a mixed-level team than FastAPI |
| **SimpleJWT**             | Access (15 min) + refresh (7 days) tokens with rotation and blacklist                                                    |
| **PostgreSQL**            | Partial unique indexes (one open clock per user), JSONB for audit payloads                                               |
| **Argon2**                | OWASP-recommended password hashing, GPU/ASIC resistant                                                                   |
| **drf-spectacular**       | Auto-generated OpenAPI schema + Swagger UI at `/api/docs`                                                                |
| **django-ratelimit**      | Brute-force protection on login (5/10 min) and clock endpoints (10/min)                                                  |
| **Redis**                 | Shared cache: rate limit counters must be the same across Gunicorn workers                                               |

### Frontend

| Technology                    | Why                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **React / TypeScript / Vite** | Fast HMR, type safety, largest ecosystem - known by the whole team                                                        |
| **Tailwind CSS / shadcn/ui**  | Utility-first CSS + copy-pasted accessible components (Radix UI). shadcn brings React Hook Form, Zod and Recharts with it |
| **TanStack Query**            | Server state cache + automatic refetch - no Redux needed                                                                  |
| **MSAL**                      | Official Microsoft SDK for Entra ID (Azure AD) login                                                                      |

### Infrastructure & Quality

| Technology                          | Role                                                        |
| ----------------------------------- | ----------------------------------------------------------- |
| Docker Compose                      | Dev + prod environments, single `docker compose up`         |
| Nginx                               | Reverse proxy, single public port                           |
| Gunicorn + PgBouncer                | Production server + DB connection pooling                   |
| GitHub Actions + GHCR               | CI pipeline + container registry with SemVer tags           |
| Ruff / ESLint / Prettier            | Linting + formatting (Python + TypeScript)                  |
| pytest-django (100%) / Vitest (80%) | Test coverage thresholds                                    |
| pip-audit / npm audit               | Dependency vulnerability scan, blocking on high severity    |
| Trivy                               | Container image scan (HIGH/CRITICAL, fixable only)          |
| gitleaks                            | Secret detection across the full git history                |
| commitlint / pre-commit             | Commit message and formatting enforcement before push       |
| Mailjet                             | Production SMTP provider (free tier: 6 000 mails/month)     |
| SonarQube Cloud                     | Bugs, security, duplication: [report and decisions](docs/QUALITY.md) |

---

## Getting Started

### Development (recommended)

The dependencies run in Docker, the two servers run on your machine with hot
reload.

```bash
git clone https://github.com/<org>/Time_Manager.git
cd Time_Manager
cp .env.example .env

# 1. Dependencies: PostgreSQL, Redis, MailHog
docker compose -f docker-compose.dev.yml up -d

# 2. Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements/dev.txt
python manage.py migrate        # creates the tables
python manage.py seed_demo      # demo accounts and data
python manage.py runserver      # http://localhost:8000

# 3. Frontend, in another terminal
cd frontend
npm install
npm run dev                     # http://localhost:5173
```

`migrate` is not optional on a fresh database: `seed_demo` only inserts rows,
it does not create the tables. Skipping it fails with
`relation "users_user" does not exist`.

| Service              | URL                            |
| -------------------- | ------------------------------ |
| Frontend             | <http://localhost:5173>          |
| API                  | <http://localhost:8000/api/v1/>  |
| Swagger docs         | <http://localhost:8000/api/docs> |
| MailHog (dev emails) | <http://localhost:8025>          |

The frontend calls `/api` on its own origin and Vite forwards it to the
backend, the same way nginx does in production. Both ends are set in
`frontend/.env.local`:

```
VITE_API_URL=/api
VITE_PROXY_TARGET=http://localhost:8000
```

### Full stack in Docker

Everything in containers behind nginx, on a single port:

```bash
cp .env.example .env
docker compose up --build
```

This stack uses the production settings: set `MFA_ENCRYPTION_KEY` in `.env`
first (see [Two-step sign-in](#two-step-sign-in)), or the backend does not start.

| Service              | URL                       |
| -------------------- | ------------------------- |
| Frontend             | <http://localhost>          |
| API                  | <http://localhost/api/v1/>  |
| Swagger docs         | <http://localhost/api/docs> |
| MailHog (dev emails) | <http://localhost:8025>     |

---

## Docker

### Prerequisites

- Docker and Docker Compose v2+
- A `.env` file at the project root (see `.env.example`)

### Three compose files

| File | Project | What it runs |
| --- | --- | --- |
| `docker-compose.dev.yml` | `tm-local-dev` | Dependencies only: PostgreSQL, Redis, MailHog |
| `docker-compose.yml` | `tm-local` | The whole stack, locally |
| `docker-compose.prod.yml` | `tm-prod` | Production |

Each file names its own project, so the three stacks never share a volume.

### Development

Start the dependencies, then run the servers on your machine with hot reload:

```bash
docker compose -f docker-compose.dev.yml up -d
cd backend && python manage.py runserver
cd frontend && npm run dev
```

### Full stack, locally

```bash
docker compose up --build -d
```

Available at `http://localhost`. Emails are captured by MailHog on
`http://localhost:8025` — nothing leaves the machine.

Rebuilding the backend recreates its container; nginx re-resolves the new
address on its own, so there is nothing else to restart.

### Production

```bash
cp .env.prod.example .env.prod
docker compose -f docker-compose.prod.yml --env-file .env.prod up --build -d
```

`.env.prod` is never committed. Generate a fresh secret key and a key for the
two-step sign-in for it:

```bash
python -c "import secrets; print(secrets.token_urlsafe(64))"                       # DJANGO_SECRET_KEY
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"  # MFA_ENCRYPTION_KEY
```

What differs from the local stack:

- **PgBouncer** sits between Django and PostgreSQL. Gunicorn runs 2×CPU+1
  workers with 4 threads each, which can ask for more connections than
  PostgreSQL accepts; PgBouncer multiplexes them onto a pool of 20.
- **An `init` service** migrates the database and collects the static files,
  then exits. The backend only starts once it has succeeded, so several
  replicas can never migrate at the same time.
- **Static files are served by nginx** from a shared volume, not by Gunicorn.
- **Mailjet** replaces MailHog. The sender address must be verified in
  Mailjet, or every send is rejected.

nginx serves plain HTTP on port 80. Online, Caddy sits in front of it,
obtains the Let's Encrypt certificate by itself and terminates TLS (see below).

### Online

**Live demo: <https://timemanager.hajalab.fr>**

```
timemanager.hajalab.fr (DNS A record, OVH)
  -> Elastic IP of one AWS EC2 machine (t3.small, Ubuntu 24.04, Stockholm)
  -> Caddy (HTTPS) -> nginx -> backend / frontend -> PostgreSQL, Redis
```

The machine runs `docker-compose.prod.yml` plus `docker-compose.azure.yml`,
which adds Caddy (the name is historical, nothing in it is specific to Azure).
Images are built by GitHub Actions on the personal mirror and pulled from GHCR:
nothing is built on the server, nor on a PC.

**Once, before the first deployment**

- EC2 instance: Ubuntu 24.04 x86, 20 GB disk, user data =
  [docs/azure-init.yml](docs/azure-init.yml) (installs Docker, adds 2 GB of swap).
- Security group: 22 from your own IPv4 only (`x.x.x.x/32`), 80 and 443 open.
- An Elastic IP on the instance, and a DNS `A` record pointing to it.
- `.env.prod` from `.env.prod.example`: new secrets, `SITE_ADDRESS` and
  `DJANGO_ALLOWED_HOSTS` = the host name, `FRONTEND_URL` = `https://` + the host
  name, `AZURE_CLIENT_ID` / `AZURE_TENANT_ID`, `ASSISTANT_API_KEY` (Groq, `gsk_`),
  `MFA_ENCRYPTION_KEY` (its own key, saved with the other secrets),
  `IMAGE_REGISTRY=ghcr.io/haja-rabemananjara`. Never `DEMO_PASSWORD`.
- If the GHCR packages are private: `sudo docker login ghcr.io` once on the VM,
  with a token that can read packages.
- Microsoft Entra ID, *Authentication*: add `https://<host>/redirect.html` as a
  single-page application address. Every new address of the site needs it.

**Session variables** (in zsh, write `${=PROD}` where bash takes `$PROD`)

```bash
VM=timemanager.hajalab.fr
KEY=~/.ssh/timemanager.pem
PROD="docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.azure.yml"
export APP_VERSION=vX.Y.Z   # a published tag
```

**Deploy or update the application**

1. Publish the images: push a tag (see [Versions](#versions-and-releases-semver)).
   On the mirror, `release.yml` builds both images, scans them with Trivy and
   pushes `ghcr.io/haja-rabemananjara/time-manager-{backend,frontend}:<tag>`.
2. Send the compose files, pull the tag and restart:

```bash
tar cz docker-compose.prod.yml docker-compose.azure.yml caddy nginx .env.prod \
  | ssh -i $KEY ubuntu@$VM 'mkdir -p app && tar xz -C app && chmod 600 app/.env.prod'
ssh -i $KEY ubuntu@$VM "cd app && sudo APP_VERSION=$APP_VERSION $PROD pull && sudo APP_VERSION=$APP_VERSION $PROD up -d --no-build"
```

`init` migrates the database before the backend starts. The previous image
stays on the machine, so going back is the last command with the old `APP_VERSION`.

**Change settings only** (`.env.prod`): send the file again (the `tar` line),
then recreate the backend. If the site answers 502 afterwards, restart nginx.

```bash
ssh -i $KEY ubuntu@$VM "cd app && sudo APP_VERSION=$APP_VERSION $PROD up -d --no-build --force-recreate backend"
ssh -i $KEY ubuntu@$VM "cd app && sudo APP_VERSION=$APP_VERSION $PROD restart nginx"
```

The Microsoft client and tenant IDs are written into the frontend when it is
built, from the mirror's repository variables `AZURE_CLIENT_ID` and
`AZURE_TENANT_ID`: after changing them, publish a new tag.

**Demo data** (the password is typed on the server and differs from the local one)

```bash
ssh -t -i $KEY ubuntu@$VM "cd app && read -rsp 'Demo password: ' DEMO_PASSWORD && echo && export DEMO_PASSWORD && \
  sudo --preserve-env=DEMO_PASSWORD APP_VERSION=$APP_VERSION $PROD run --rm -e DEMO_PASSWORD -e POSTGRES_HOST=db \
  -e DJANGO_SETTINGS_MODULE=config.settings.dev backend python manage.py seed_demo --reset --weeks 12"
```

`--reset` only removes the `@demoprimebank.test` accounts. Real accounts stay,
but the demo teams are created again: give them back to their managers.

The history stops the day before the seed. To add the days that passed since,
without touching accounts, teams or the audit log, run the same command with
`seed_demo --extend` in place of `seed_demo --reset --weeks 12`.

**Logs and state**

```bash
ssh -i $KEY ubuntu@$VM "cd app && sudo APP_VERSION=$APP_VERSION $PROD ps -a"
ssh -i $KEY ubuntu@$VM "cd app && sudo APP_VERSION=$APP_VERSION $PROD logs backend --tail 50"
```

Data lives in Docker volumes (`tm-prod_pg_data`, `tm-prod_media_data`,
`tm-prod_caddy_data`) and survives every command above. Never run `down -v`
on the server: it deletes the database.

### Scheduled jobs

The `scheduler` service (in both `docker-compose.yml` and
`docker-compose.prod.yml`) runs two loops:

| When | Command | What it does |
| --- | --- | --- |
| Every 5 minutes | `send_reminders` | Clock-in and clock-out reminders, in the app and by push |
| Every 5 minutes | `mark_forgotten_clocks` | Marks clocks left open since a previous day as incomplete |
| Every 5 minutes | `send_alerts` | Long day and forgotten clock-out alerts, in the app and by push |
| Every night at 1:00 (Paris) | `check_compliance`, `anonymize_expired_users` | Working-time alerts, account anonymization |

A person gets a clock-in reminder before their first planned slot of the day
if they have not clocked in, and a clock-out reminder before their last slot
ends while their clock is open. The delays are theirs (Paramètres >
Notifications) or the company's. A reminder is never sent twice, so the
command can run again at any time. To try it at another moment:

```bash
docker compose exec scheduler python manage.py send_reminders --at 2026-12-16T08:45:00+01:00
```

Alerts are about a clock still open. A person whose clock has been open for
9 h 30 gets a "long day" alert; a clock from a previous day still open after
14 hours sends a "forgotten clock-out" alert. Both limits come from the
company settings (`long_shift_warning_min`, `incomplete_after_hours`). Each
clock gets each alert once, only clocks from the last 7 days are checked, and
turning reminders off does not stop alerts. The managers of the person's
teams get a "clock to fix" notification for a forgotten clock-out.

Just before the alerts, a forgotten clock is marked incomplete. No departure
time is invented: it counts zero hours until a correction is approved, the
person can clock in again, and nobody can close yesterday's clock today. The
system signs an audit line for each one. Try it the same way:

```bash
docker compose exec scheduler python manage.py send_alerts --at 2026-12-16T18:00:00+01:00
```

After changing the scheduler, recreate it on the server: `up -d` does it.

What is kept after a departure, for how long, and what anonymization erases:
[docs/RGPD.md](docs/RGPD.md). Durations are to be confirmed by the DPO.

### Emails

Development emails are captured by MailHog — nothing leaves the machine.
Open <http://localhost:8025> to read them.

Production uses Mailjet. The variables are documented (commented out) in
`.env.example`; the sender address must be verified in Mailjet or every
send is rejected.

### Migrations

```bash
# Full stack
docker compose exec backend python manage.py migrate

# Dev (local runserver)
python manage.py migrate
```

### Create superuser

```bash
# Full stack
docker compose exec backend python manage.py createsuperuser

# Dev
python manage.py createsuperuser
```

### Useful commands

```bash
# View logs
docker compose logs -f

# View logs for a specific service
docker compose logs -f backend

# Stop all services
docker compose down

# Stop and remove volumes (resets database)
docker compose down -v

# Rebuild a single service
docker compose build backend
```

### Services

| Service  | Internal port | Description                |
|----------|---------------|----------------------------|
| nginx    | 80 (exposed)  | Reverse proxy              |
| backend  | 8000          | Django + Gunicorn          |
| frontend | 8080          | React (nginx-unprivileged) |
| db       | 5432          | PostgreSQL 16              |
| mailhog  | 8025 (exposed)| Email testing UI           |
| redis    | 6379          | Shared cache (rate limits) |

---

## Audit log

Sensitive actions (role changes, account and team changes, failed logins...)
are recorded in an append-only log: lines can be read, never edited or deleted.
Admins read it on the audit screen, <http://localhost:5173/audit> in
development, from the sidebar. Lines come newest first, in Paris time, and can
be filtered by actor, action type and period. The target of a line links to the
person (`/utilisateurs?compte=<id>`) or the team (`/equipes?equipe=<id>`): the
address holds an identifier, never a name. A deleted target has no link, and
following one writes nothing to the log. The API behind it is
`GET /api/v1/audit`, documented in Swagger.

## Clocking rules

- One open clock per person: a second clock-in creates nothing and returns the open one (HTTP 200), so a double click or a retry is harmless. A partial unique index in the database enforces it.
- Night shifts are not part of the company's organisation. If a clock still crosses midnight, reports split its hours by calendar day, while legal checks count them on the day it started.

## Clock-in kiosk

A screen at the entrance shows a QR code and the same 6-digit code, both
changing every 30 seconds. The employee scans it with their phone, or types the
code from « Pointer avec le code de la borne », then taps once: the button
records the arrival or the departure according to the open clock, never the
time of day.

```
screen /kiosk  -- GET /api/v1/kiosks/code (X-Kiosk-Key) -->  code + seconds left
phone /scan?c=482193  -- POST /api/v1/clocks/in|out {kiosk_code} -->  source qr + kiosk
```

- Create a kiosk: `python manage.py create_kiosk Accueil --location Hall`
  (online: `$PROD exec backend ...` on the VM). The key is shown once; only its
  SHA-256 hash is stored. Open `/kiosk` on the screen and paste it: it stays in
  that browser. `/kiosk?reset` forgets it; a disabled kiosk asks for a new key.
- The code is computed by the server from a seed encrypted with
  `MFA_ENCRYPTION_KEY`, which never reaches the screen. It is valid during its
  30 seconds and the previous ones (typing time), never the next ones, and it is
  not single use: everyone arriving at once scans the same one. Clocking stays
  limited to 10 requests per minute per person.
- A kiosk clock forces the office mode and counts like any other clock in every
  KPI. Reports only add « Confirmé en borne » to the team comparison: the share
  of clocked days with a scan, hidden under 5 people. No geolocation, no photo.
- On the phone, sign in with « Rester connecté »: the camera opens the link in
  a new tab, which cannot read a session kept for one tab only.

## Public holidays

The eleven French public holidays are computed for any year in
`backend/core/holidays.py`. They owe no hours, and a slot planned on one of them
is not expected in the KPIs. Hours clocked on a public holiday still count. The
two extra days of Alsace-Moselle are left out, and Whit Monday counts as a day off.

## Monthly statement of hours

« Mes pointages » offers a PDF of any finished month among the last twelve:
hours worked and due, gap to the contract, absences, then every day of the
month. A manager or an admin finds the one of a team member in « Rapports »,
with the detail per person. It uses the same figures as the reports, hides
health and family reasons from managers, and is not a payslip: the application
holds no pay. Reading someone else's statement is recorded in the audit log.
The API is `/api/v1/reports/timesheet/?month=2026-11&user=<id>`.

## 3D office view

The "Plan du bureau" screen (`/bureau`, visible to every role) draws the head
office in 3D with three.js: one floor per pole (five floors), up to 24 desks
per floor (120 in total). It is a view by team, not a seating plan: beyond the
seats, people are in the presence list beside it. Desks are filled from the
users API, which only returns what the caller may see, and nobody is made up.
Without WebGL, the page says so and the list still works. Each
employee is a figure at their desk, coloured by today's status from
`GET /api/v1/presence/today` (`backend/apps/presence/`). People at the office
walk in from the street; remote workers sit at once; the others (on leave,
unavailable, clocked out, public holiday or weekend, absent) sit faded, with
their status next to their name. The
toolbar shows everyone, the present people (office and remote) or the absent
ones, with a count on each button. The presence list beside the scene gives
arrival times and filters. Sensitive absence reasons are never returned.

Demo data stops before today, so in development run
`python manage.py seed_presence_today` (DEBUG only, local database) to give the
demo accounts a status for today; `--reset` removes it.

## Clock corrections

An employee can ask to correct one of their clocks, or to add a forgotten
arrival, with a reason (up to 30 days back, never in the future, 14 hours at
most with the default `incomplete_after_hours`). A manager of
the team, or an admin, approves or rejects it; nobody decides their own
request, so a manager's request goes to an admin. Approving never edits the
original clock: it creates a new one linked through `replaces` and marks the
original `superseded`, in one transaction, so hours are counted once. Only one
request can be pending per clock. For a forgotten arrival, the approver gives
the work mode. The API is `/api/v1/corrections/` (`scope=mine|team`, `approve`,
`reject`), documented in Swagger. Every decision is recorded in the audit log.

In the web app, « Mes pointages » offers three requests: "Déclarer mon départ"
on a clock marked incomplete, "Corriger" on a finished clock, and "Ajouter un
pointage oublié" for a day nobody clocked. The person gives the times and a
reason; the request goes to their managers, who see it on the manager page under
« Pointages à corriger ». A person without a manager notifies the admins
instead, who find the same list on their home page while a request waits. A
refusal always
carries a comment, sent back to the person. Both sides are notified.


Before a month is closed, admins open « Avant clôture » (`/cloture`): requests
still waiting, grouped by the manager who decides, plus the number of forgotten
departures nobody declared. « Relancer » notifies the manager, once a day at
most. The API is `/api/v1/corrections/closing/` and `closing/remind/`.

## Leave requests

An employee asks for a leave in « Mon planning » and withdraws it while nobody
has answered. Their managers decide on the manager page; a person without a
manager notifies the admins, who find the request on their home page. Accepting
records the absence and closes the request in one transaction, so a pending
request never counts in the KPIs. A refusal always carries a comment, and
nobody decides on their own request. A sick leave is declared, not requested.
Paid leave and RTT are limited to 24 working days (Saturdays included) per
request, the other types to one year.
The API is `/api/v1/leave-requests/` (`scope=mine|team`, `approve`, `reject`).

## Signed-in devices

Each login opens a session for the device, named from its browser
("Chrome sur Windows", "Safari sur iPhone"). No IP address is kept. The
session id travels in the tokens (claim `sid`), so it survives the rotation of
the refresh token. In Paramètres > « Appareils connectés » a person sees their
devices and signs one, or all the others, out. A closed session is refused on
its next request, without waiting for the access token to expire. Logging out
closes the session too, and changing the password closes all the others. A
session unused for 7 days is deleted at the next login. API: `GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/<id>`,
`DELETE /api/v1/auth/sessions/others`.

## Two-step sign-in

Optional, for the password login only: the Microsoft login keeps the rules of
Entra ID. In Paramètres > « Double authentification » a person scans a QR code
with an authenticator app (Microsoft Authenticator, Google Authenticator), or
types its key, then confirms with a first code and gets 8 single-use recovery
codes, shown once.

```
email + password -> MFA off: tokens
                 -> MFA on:  { mfa_required, mfa_token } (5 min)
mfa_token + code -> tokens   (POST /api/v1/auth/mfa/verify)
```

- The secret is encrypted with `MFA_ENCRYPTION_KEY` (Fernet); recovery codes are
  hashed. Losing the key disables every two-step sign-in: keep a copy. Empty in
  development, a key derived from `DJANGO_SECRET_KEY` is used; production refuses
  to start without one.
- A code is accepted once (no replay), 5 attempts per 10 minutes.
- Turning it off asks for the password and a code. Activation, deactivation and
  each recovery code used are audited and sent by e-mail, whatever the
  notification settings.
- Known limits: no "remember this device"; an account without a password
  (Microsoft only) cannot turn it off by itself.

API: `GET /api/v1/auth/mfa`, `POST /api/v1/auth/mfa/setup`, `.../confirm`,
`.../verify`, `.../recovery-codes`, `.../disable`.

## Forgotten password

The sign-in page leads to a form that asks for an e-mail address. If an active
account has it, a link is sent. It lives 30 minutes (`PASSWORD_RESET_TIMEOUT`)
and works once: nothing is stored, the token depends on the current password.
The answer is the same when no account exists, with 3 requests per hour for one
address. A new password signs out every device and is confirmed by e-mail; the
two-step sign-in stays required. The link starts with `FRONTEND_URL`.

## Invitation of a new user

An account created without a password, by hand or from a CSV file, gets an
e-mail with two ways in: sign in with Microsoft, or create a password from a
link. The link lives 72 hours (`INVITATION_TIMEOUT`) and works once. It is
signed, never stored, and dies when the password or the address changes. After
that, "Mot de passe oublié" sends a new one. When the admin chooses the
password, the e-mail says to use the one they passed on.

## Idle logout

A session with no click, key or scroll for 30 minutes shows a warning with a
60 second countdown. Without "Rester connecté", the app revokes the refresh
token and goes back to the login page, which says why. Activity in another tab
of the same browser counts. This is a security measure only: an open clock is
never closed by it. The delays are in `frontend/src/features/auth/idle.ts`.

## AI assistant

Managers and admins can question the hours of a team in plain French, from
"Assistant IA" in the sidebar: a summary of the month, who is over their
contract, how punctuality evolves, what to look at first.

- **Off by default.** Set `ASSISTANT_API_KEY` in `.env` (never in Git) and
  restart the backend. The key comes from <https://aistudio.google.com/apikey>.
- **Free for development only.** Google's
  [terms](https://ai.google.dev/gemini-api/terms) ask for a project with billing
  on as soon as the application is open to users in Europe, and for no personal
  data on the free tier: use the demo accounts.
- **Any service.** Gemini is the default. `ASSISTANT_API_URL` and
  `ASSISTANT_MODEL` point to another OpenAI-compatible API (Mistral, Groq, or
  Ollama), without a change in the code. One call has 40 s to answer: too short
  for Ollama on a laptop without a graphics card.
- **Online, Groq.** The online server uses Groq's free tier, which may be opened
  to other users: see [docs/AZURE.md](docs/AZURE.md#5-ai-assistant). The key
  starts with `gsk_`: a Google key sent to Groq is refused (401, shown as 503).
- **Read only, same rights as the reports.** The team is checked by the API and
  is not something the model can choose. Figures come from the services behind
  the reports page; the list under each answer shows what was read.
- **Names stay here.** The model reads codes (`COLLAB_3`); the backend puts the
  names back in the answer. E-mails, identifiers and reasons of absence are
  never sent. Hours are, under those codes. A name typed with a spelling
  mistake, or of someone outside the team, is not recognised and is sent as is.
- **Nothing is stored.** The conversation lives in the page. The audit log keeps
  who asked about which team, without the question. 30 questions per hour each.

The code is in `backend/apps/assistant/`: `pseudonyms.py` (names), `tools.py`
(what can be read), `agent.py` (the conversation with the AI service).

## Project Structure

> _To be completed as the project grows._

## Database Schema

> _To be completed._

## API Documentation

> _Available at `/api/docs` when the backend is running._

---

### Demo data

```bash
python manage.py seed_demo --reset --users 120
```

Creates accounts on `@demoprimebank.test`. They all share one password: the
value of `DEMO_PASSWORD` in your `.env`, also printed at the end of the command.
Every employee gets a realistic profile (regular, late, remote, part time,
long absence…), so the KPIs and manager alerts have something to show.
The command prints the eighteen demo accounts and what each one demonstrates.
The data also holds kiosk scans (two inactive demo kiosks) and leave requests
at every stage. The history stops yesterday: `seed_demo --extend` adds the days
that passed since the last seed, and nothing else.
Development only: it refuses to run with `DEBUG=False`.

---

## Conventions

- **Code & commits**: English
- **Documentation**: French
- **Branches**: `feat/TM-XX-slug` from `develop`
- **Commits**: [Conventional Commits](https://www.conventionalcommits.org/)
- **Merge**: PR to `develop` (1 approval) - PR `develop` → `main` (2 approvals, end of milestone)
- **Tags**: SemVer on `main` - `v0.1.0` per milestone, `v1.0.0` at final presentation

See [HOWTOCONTRIBUTE.md](./HOWTOCONTRIBUTE.md) for the full workflow.

---

## Design

The frontend follows [UI_GUIDELINES.md](./UI_GUIDELINES.md) - palette, typography, components, accessibility and micro-interactions. Inspired by modern SaaS tools (Lucca-style).

---

### Accessibility and dark patterns

Accessibility rules and the dark patterns list are in [docs/UI_GUIDELINES.md](docs/UI_GUIDELINES.md) (sections 8 and 9). Each main page has an axe test (`*.a11y.test.tsx`) that runs in CI and blocks the PR on a violation. Two wording tests refuse guilt-tripping phrases in the pages, notifications and e-mails.

---

## Versions and releases (SemVer)

Format: `vMAJOR.MINOR.PATCH` (e.g. `v0.1.0`). An `-rc.1` does not move `latest`.

| Tag | When |
| --- | --- |
| `v0.1.0` | End of Milestone 0 (DevOps groundwork) |
| `v0.x.0` | End of each milestone |
| `v1.0.0` | Final defence |

To publish: `git tag -a vX.Y.Z -m "message"` then `git push origin vX.Y.Z`.
`release.yml` runs on the personal mirror only (repository variable
`RELEASE_ENABLED=true`): the school repository cannot publish to GHCR. Once the
images are published, set `APP_VERSION=vX.Y.Z` and follow [Online](#online).

---

## Authors

---

## License

Academic project

## Notifications push

- Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in the `.env` file (one key pair per environment).
- After changing the keys, recreate the `backend` and `scheduler` services, then re-enable push notifications.
- Only compliance alerts are automatically sent as push notifications.
