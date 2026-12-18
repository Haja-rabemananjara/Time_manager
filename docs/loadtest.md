# Load Testing Results for Clock-ins 

## 1. Objectives

Three scenarios, defined by ticket #74:

| Scenario | Command | Load |
|---|---|---|
| Peak Rush | `run.sh pic` | 600 users log in and clock in within 10 s |
| Extended Rush | `run.sh etendu` | 4000 users clock in within 10 min |
| Anti-duplicate | `run.sh doublon` | 100 users each send 5 `POST /clocks/in` within 1 s |

A run is successful if:

- the **p95 of `POST /clocks/in` remains under 500 ms**;
- **no 5xx responses** or server-dropped connections occur;
- **no duplicate clock-ins**: at most one 201 per user on the Locust side, and `check_open_clocks` finds no one with two open clock-ins since the start of the run.

The locustfile checks the first two conditions and exits with code 1 otherwise. Login times are measured but not bound to the 500 ms limit: Argon2 purposefully costs about 0.15 s of CPU time per connection.

Duplicates are also prevented at the database level: the `clock_one_open_per_user` constraint rejects a second open clock-in, and the service then returns the existing clock-in with a 200 status code. The test verifies that this holds up under high concurrency.

## 2. Running a Scenario

From the repository root, with `DEMO_PASSWORD` set in `.env`:

```bash
sh backend/loadtests/run.sh doublon    
```

The script:

1. Starts the stack using `docker-compose.loadtest.yml`, under the **`tm-loadtest`** project: its own database, no published ports. The stack at `http://localhost` is neither rebuilt nor re-seeded;
2. Places **PgBouncer** between Django and PostgreSQL, just like in `docker-compose.prod.yml`. `prod.py` opens one connection per request (`CONN_MAX_AGE = 0`) because connection pooling is offloaded to PgBouncer: measuring without it would represent neither local nor production realities;
3. Re-creates 4300 demo accounts (`seed_demo --reset --weeks 1`), which is slightly more than 4000 employees. The seed uses `dev.py` and speaks directly to PostgreSQL, while the load test uses `prod.py`, gunicorn, and PgBouncer;
4. Launches Locust in a container against `http://nginx`;
5. Verifies the database with `python manage.py check_open_clocks --since <run_start>`.

Results: `backend/loadtests/results/<scenario>_stats.csv` and `<scenario>.html`.
To clean up everything afterwards:

```bash
docker compose -p tm-loadtest -f docker-compose.yml -f docker-compose.loadtest.yml \
  --profile loadtest down -v
```

The password is never exposed: it is sourced from `.env`, and the script filters out the line where `seed_demo` displays it.

### From GitHub

The **Load test** workflow (Actions tab, *Run workflow*) runs a single scenario, or all three, on a self-hosted runner. It generates a disposable `.env` with random values (no actual secrets), publishes the CSVs and the HTML report as artifacts, outputs a summary table in the run summary, and tears down the stack.

## 3. Results from December 17, 2026

Locust 2.47.0, `tm-loadtest` stack (`prod.py`, gunicorn with 17 workers (`gthread` × 4 threads), PgBouncer in transaction mode, Redis), Windows 11 host, Docker Desktop (WSL2, 8 CPUs, 6.7 GB RAM).

| Scenario | Clock-ins | 5xx | Duplicates | Clock-in p50 / p95 | Login p50 / p95 |
|---|---|---|---|---|---|
| Anti-duplicate (100 × 5) | 500, including 100 created | 0 | **0** | 4.9 s / 6.9 s | 11 s / 13 s |
| Peak Rush (600 in 10 s) | 600 | 0 | **0** | 10 s / 33 s | 29 s / 47 s |
| Extended Rush (4000 in 10 min) | 4083 ¹ | 0 | **0** | 5.6 s / 40 s | 8.5 s / 44 s |

¹ Locust was replacing spawned users that exited: 83 more than expected. This has since been fixed; the locustfile now stops at `-u` accounts.

- **Zero 5xx errors, zero disconnected sessions, zero duplicates.** Core objectives met.
- **p95 < 500 ms: not met.** This metric does not accurately reflect the application's performance, as explained below.

### Why Latencies Do Not Reflect Actual Application Performance

- Under no load, a clock-in takes **20 to 40 ms** over HTTP, and 36 ms inside Django across 5 SQL queries. Logging in takes 0.2 s, of which 0.15 s is spent on Argon2 hashing.
- On this specific host, even `GET /api/v1/health` (which touches neither the database nor the cache) caps out at **109 requests/s** with a p95 of 1.3 s under 40 concurrent requests.
- The Docker VM had an **idle load average of 9 on 8 CPUs** before any testing began, due to unrelated running containers (one consuming 72% CPU), the local dev stack, and a development database.
- Running 8 parallel Argon2 hash verifications took 0.15 s in one run and 3.3 s in another just minutes apart: latency measurements on this machine are highly inconsistent.

The extended rush clearly demonstrates this: 6.7 new arrivals per second (representing roughly 1 CPU core dedicated to hashing) was enough to inflate the p95 latency to 40 s.

### What Remains to Be Measured

Reliable latency metrics must be collected on a dedicated machine: either via the **Load test** workflow on the self-hosted runner, or on the demo VM outside of peak hours. Even on an idle machine, 600 logins in 10 s require 600 × 0.15 s = 90 s of cumulative CPU time, which equals at least 11 s of flat-out computation on 8 cores. Consequently, **peak rush login times cannot meet the 500 ms target** without weakening Argon2, which is not an option. The latency target only applies to the clock-in action itself, once the user is authenticated.

## 4. History

Metrics recorded prior to introducing the `tm-loadtest` stack: without PgBouncer, on the local stack's database, using the old locustfile (where users clocked in continuously and hit the rate limit of 10 clock-ins per minute, resulting in 429 status codes).

### October 20, 2026

Metrics recorded **before** three significant changes that affected test outcomes: the rate-limiting cache backend was migrated from `LocMemCache` to Redis (H7), Batch B reduced the SQL query count for reports by 40x, and Locust was upgraded from 2.37 to 2.47. These remain the baseline until a new run replaces them, but they no longer describe the current stack.

- **Anti-duplicate**: `POST /clocks/in (doublon)`: 251 requests, 38 failures (429 - 15.14%), median 1400 ms, p95 5500 ms. 0 users with more than one open clock-in.
- **Peak Rush**: `POST /clocks/in`: 355 requests, 51 failures (429), median 2100 ms, p95 24000 ms. Login: 203 successful out of 600, median 84 s. 0 users with more than one open clock-in.
- **Extended Rush**: `POST /clocks/in`: 25,011 requests, 2,128 failures (829 429s, 1,299 `RemoteDisconnected`), median 20 s, p95 113 s. Login: 2,013 requests, 22 `RemoteDisconnected`, median 56 s, p95 321 s. 0 users with more than one open clock-in (end-of-run verification).
- **Rush without Login**: 634 requests, 0 failures, median 5.4 s, p95 12 s. 0 users with more than one open clock-in.
- **Creation under No Load**: median 0.254 s, p95 0.274 s over 100 accounts, all returning 201.

### November 22, 2026, Anti-duplicate Scenario

Locust 2.47.0 run from host, 100 users spawning within 1 s, 30 s run duration, against the `tm-local` stack (`prod.py`, gunicorn, Redis, **no PgBouncer**).

| Request | Count | Failures | Median | p95 | Max |
|---|---|---|---|---|---|
| `POST /auth/login` | 100 | **0** | 11,000 ms | 21,000 ms | 23,364 ms |
| `POST /clocks/in` | 2,117 | 1,201 (429) | 220 ms | 1,500 ms | 16,046 ms |

- **Zero 5xx responses.**
- **0 users with multiple open clock-ins.** Target met.
- First successful run using the consolidated load testing file. The five root causes of failure from the previous version (missing `decouple` import in the image, incorrect domain, invalid address format, `Host` header rejected by `ALLOWED_HOSTS`, and disconnected database) were all resolved.

**Logins are CPU-bound and represent the primary bottleneck.** Handling 100 logins in 25 seconds (an average of 4 per second) yielded a median response time of 11 s. Argon2 costs approximately 0.2 s of CPU time per hash: launching 100 hashes simultaneously exhausts roughly 20 seconds of cumulative CPU capacity, matching the maximum latency observed. The clock-in action itself is not the bottleneck, maintaining a median latency of 220 ms.

*Context:* A spawn rate of `-r 100` forces all 100 users to arrive in a single second. In a real-world scenario, 600 users would join gradually over several minutes. This test measures an artificial spike, illustrating a system ceiling rather than typical day-to-day responsiveness.

**The 57% rate of 429 status codes is the expected behavior**, not an anomaly: the scenario loops continuously without delays, meaning each user attempted about twenty clock-ins in 25 seconds against a limit of 10 per minute. This should not be compared directly to October's 15.14% failure rate, as this run processed 2,117 clock-ins compared to 251 (an 8x increase in load).

### Interpretation of Results

- The 429 codes stem from the per-user rate limit (10 clock-ins per minute, defined in `backend/apps/clocks/ratelimit.py`). **On October 20**, the cache backend used was `LocMemCache` (local memory), meaning limits were tracked per-worker rather than globally. This prevented accurate measurements. Switching to Redis resolved this, meaning subsequent runs provide reliable data.
- A clock-in returning a 200 status code is an idempotent response for an already open clock-in, not a new creation. Latencies in most runs mostly measure this idempotent code path.
- `RemoteDisconnected` errors were caused by gunicorn workers being killed due to `WORKER TIMEOUT` (30 s timeout, 17 `gthread` workers running on 8 CPUs). No 5xx responses were actually written by the application.
- Argon2 hashing costs about 0.2 s per login. However, this is not the sole factor: the "Rush without login" scenario also showed a p95 latency of 12 s.
- **p95 < 500 ms target**: Met under zero load, but not met under heavy load.
- `CONN_MAX_AGE` **is** explicitly set to `0` in `config/settings/prod.py` alongside `DISABLE_SERVER_SIDE_CURSORS = True`. This setup is recommended by Django documentation when running behind **PgBouncer** in transaction pooling mode, forcing a fresh connection per request while offloading pooling. However, PgBouncer was missing from `docker-compose.yml` during the October runs, meaning those tests paid the performance cost of frequent connection handshakes without any pooling benefits. This is a configuration decision that needs to be permanently settled.
- `dev.py` configures `CONN_MAX_AGE: 60` while `prod.py` uses `0`. Local tests run with persistent connections, whereas the staging/test stacks do not, leading to inconsistent behavior for the same codebase.

### Limitations of Current Runs

- Only a single test execution per scenario.
- Executed on a local Docker environment under Windows/WSL2.
- No established baseline run.
- Console output was truncated on some runs.
- The extended rush scenario lacked a separate duplicate-check step.

### Next Steps

- **Connection pooling resolved**: The load testing stack now includes PgBouncer, mirroring production (see Section 2).
- **Scenarios rewritten** in accordance with ticket #74, each running against a fresh seed (see Section 3). Every user now clocks in exactly once (rush scenarios) or five times (anti-duplicate scenario), preventing the rate limiter from skewing latency metrics.
- Remaining items: `BrowsingUser` has no test run yet, and a manager-focused scenario targeting `/reports/global/` remains to be written.
