# Code quality: reading the SonarQube report

Report: [SonarQube Cloud, project Time_manager](https://sonarcloud.io/summary/overall?id=Haja-rabemananjara_Time_manager).
Profile: "Sonar way core", the default one. Read on 28 December 2026, branch `develop`.

## Figures

| Measure | Value | Required on new code |
| --- | --- | --- |
| Coverage | 94.6% | 80% |
| Duplicated lines | 0.6% | 3% at most |
| Reliability, maintainability | A, A | - |
| Security | C, because of the demo data below | A |
| Findings fixed | 35 | - |

## Fixed

| Finding | Count | What we did |
| --- | --- | --- |
| Passwords written in the seed and the load test | 3 | Read from the environment; `seed_dev` removed |
| CI and Docker dependencies not locked | 19 | Exact versions, hashes, commit digests, no install scripts |
| Sorting and `reduce` that could give a wrong order | 8 | Explicit comparison and initial value |
| Others (unhandled promise, slow regular expression, HTTP methods, focus, demo data) | 5 | Corrected one by one |
| `COPY . .` in the backend image | 1 | Explicit list of what the server runs: `manage.py`, `gunicorn.conf.py`, `config/`, `core/`, `apps/` |

## Justified

A finding is ignored only for one rule in one file, in `sonar-project.properties`.

| Finding | Where | Why it is not a defect |
| --- | --- | --- |
| Pseudorandom generator (`python:S2245`) | `backend/apps/system/demo_data.py` | It draws demo schedules, never a password or a token. Each draw has a fixed seed so that two runs give the same data, which a secure generator cannot do. `seed_demo` refuses to run outside development. |
| Pseudorandom generator (`python:S2245`) | `backend/apps/presence/management/commands/seed_presence_today.py` | Same case: the status of the day of each demo account, drawn from the account and the date so that a second run changes nothing. Development settings only. |
| `tabIndex` on a non-interactive element (`typescript:S6845`) | `frontend/src/features/reports/components/ScrollBox.tsx` | Without it, a keyboard user cannot scroll the table. The area has a role and a name for screen readers. |
| Public writable directory | `backend/gunicorn.conf.py` | `/dev/shm` only holds the heartbeat files of the workers. Marked as a false positive in SonarQube. |

## When a new finding appears

1. Security or reliability: fix it before merging.
2. Not a defect: write the reason in the table above, then add the rule and the
   file to `sonar-project.properties`. Never ignore a rule for the whole project.
