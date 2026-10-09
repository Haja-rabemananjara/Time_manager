# Time Manager PrimeBank

A full-stack time management application built for **PrimeBank**, a digital bank with 600+ employees across 5 departments (IT, Finance, HR, Operations, Customer Service).

Employees clock in/out and track their hours. Managers supervise teams through KPI dashboards. Admins handle roles and audit trails.

---

## Architecture

**Monolithic modular** : a single Django backend exposing a REST API, consumed by an independent React SPA, orchestrated by Docker Compose.

```
          Browser
             │ :80
      ┌──────▼──────┐
      │    Nginx     │  reverse proxy
      │ /api → back  │
      │ /*   → front │
      └──┬───────┬───┘
   ┌─────▼──┐ ┌──▼────────┐
   │ Django  │ │ React SPA │
   │  + DRF  │ │ Vite build│
   └────┬────┘ └───────────┘
   ┌────▼────┐
   │ Postgres│
   └─────────┘
```

**Why not microservices?** With 4 developers and a peak load of ~200 req/s, a monolith is simpler to deploy, test and debug. Django apps are isolated by `import-linter` (no cross-app model imports), so extraction to microservices remains possible later without rewriting.

---

## Tech Stack

### Backend

| Technology | Why |
|---|---|
| **Python 3.12 / Django 5 / DRF** | Mature ORM, built-in auth, admin panel, structured project layout, better guardrails for a mixed-level team than FastAPI |
| **SimpleJWT** | Access (15 min) + refresh (7 days) tokens with rotation and blacklist |
| **PostgreSQL 16** | Partial unique indexes (one open clock per user), JSONB for audit payloads |
| **Argon2** | OWASP-recommended password hashing, GPU/ASIC resistant |
| **drf-spectacular** | Auto-generated OpenAPI 3.0 schema + Swagger UI at `/api/docs` |
| **django-ratelimit** | Brute-force protection on login (5/10 min) and clock endpoints (10/min) |

### Frontend

| Technology | Why |
|---|---|
| **React 19 / TypeScript 6 / Vite 8** | Fast HMR, type safety, largest ecosystem - known by the whole team |
| **Tailwind CSS 4 / shadcn/ui** | Utility-first CSS + copy-pasted accessible components (Radix UI). shadcn brings React Hook Form, Zod and Recharts with it |
| **TanStack Query** | Server state cache + automatic refetch - no Redux needed |
| **MSAL** | Official Microsoft SDK for Entra ID (Azure AD) login |

### Infrastructure & Quality

| Technology | Role |
|---|---|
| Docker Compose | Dev + prod environments, single `docker compose up` |
| Nginx | Reverse proxy, single public port |
| Gunicorn + PgBouncer | Production server + DB connection pooling |
| GitHub Actions + GHCR | CI pipeline + container registry with SemVer tags |
| Ruff / ESLint / Prettier | Linting + formatting (Python + TypeScript) |
| pytest-django (100%) / Vitest (80%) | Test coverage thresholds |
| Trivy / gitleaks / commitlint | Security scan, secret detection, commit message enforcement |

---

## Getting Started

### With Docker (recommended)

```bash
git clone https://github.com/<org>/Time_Manager.git
cd Time_Manager
cp .env.example .env
docker compose up --build
```

| Service | URL |
|---|---|
| Frontend | http://localhost |
| API | http://localhost/api/v1/ |
| Swagger docs | http://localhost/api/docs |
| MailHog (dev emails) | http://localhost:8025 |

### Local development (without Docker)

```bash
# Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements/dev.txt
python manage.py migrate
python manage.py runserver   

# Frontend
cd frontend
npm install
npm run dev                  
```

---

## Project Structure

> *To be completed as the project grows.*

## Database Schema

> *To be completed.*

## API Documentation

> *Available at `/api/docs` when the backend is running.*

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

## Authors


---

## License

Academic project