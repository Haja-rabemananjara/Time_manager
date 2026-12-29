"""Load tests for clock-ins (ticket #74): rush hour and duplicate bursts.

Three scenarios, all against the local stack with PgBouncer in front of
PostgreSQL, as in production:

    Rush pic      RushUser         -u 600  -r 60    600 users clock in within 10 s
    Rush étendu   RushUser         -u 4000 -r 6.67  4000 users clock in within 10 min
    Anti-doublon  AntiDoublonUser  -u 100  -r 100   100 users send 5 POST /clocks/in in 1 s

backend/loadtests/run.sh seeds the accounts, runs one scenario and checks the
database afterwards. docs/loadtest.md has the commands and the results.

The run fails (exit code 1) unless the objectives hold:
- p95 of POST /clocks/in under LOADTEST_P95_MS (500 ms by default),
- no 5xx and no dropped connection,
- no second clock-in created for the same user (one 201 per user at most).

The login is measured but not held to the 500 ms: Argon2 is slow on purpose.

The password comes from DEMO_PASSWORD, never from this file. The accounts are
read from accounts.txt, which seed_demo --accounts-file writes.
"""

import os
import threading
import time

import gevent
import gevent.event
from locust import HttpUser, between, events, task
from locust.exception import StopUser

HERE = os.path.dirname(__file__)
ACCOUNTS_PATH = os.path.join(HERE, "accounts.txt")

CLOCK_IN = "POST /clocks/in"
DUPLICATE_BURST = 5
BURST_WINDOW_S = 1.0
# A failed login stops its user: the bursts leave anyway after this long.
LOGIN_WAIT_S = 180


def _read_accounts():
    """Addresses written by seed_demo, one per line."""
    with open(ACCOUNTS_PATH, encoding="utf-8") as handle:
        return [line.strip() for line in handle if line.strip()]


class Accounts:
    """Hands out each account once: the rate limit and the check count per user."""

    def __init__(self, addresses):
        self._addresses = addresses
        self._next = 0
        self._lock = threading.Lock()

    def take(self, limit):
        """The next account, or StopUser once `limit` users have had one.

        Locust replaces a user that stops to keep -u users running: without the
        limit, a rush of 4000 would carry on with the accounts after the 4000th.
        """
        with self._lock:
            if self._next >= min(limit, len(self._addresses)):
                raise StopUser()
            address = self._addresses[self._next]
            self._next += 1
            return address


class Tally:
    """What the objectives need beyond Locust's own statistics."""

    def __init__(self):
        self.server_errors = 0
        self.duplicates = 0
        self.slow_bursts = 0


TALLY = Tally()
ACCOUNTS = None


@events.init.add_listener
def _load_accounts(environment, **_kwargs):
    global ACCOUNTS
    ACCOUNTS = Accounts(_read_accounts())


@events.request.add_listener
def _count_server_errors(response=None, exception=None, **_kwargs):
    """A 5xx, or a connection the server dropped (worker killed by its timeout)."""
    status = getattr(response, "status_code", 0) or 0
    if status >= 500 or (exception is not None and status == 0):
        TALLY.server_errors += 1


def check_objectives(stats, tally, p95_limit_ms):
    """Returns the objectives that failed, as sentences. Empty when all hold."""
    failures = []
    for entry in stats.entries.values():
        if not entry.name.startswith(CLOCK_IN) or not entry.num_requests:
            continue
        p95 = entry.get_response_time_percentile(0.95)
        if p95 > p95_limit_ms:
            failures.append(f"{entry.name} : p95 {p95:.0f} ms > {p95_limit_ms} ms")
    if tally.server_errors:
        failures.append(f"{tally.server_errors} erreur(s) 5xx ou connexion coupée")
    if tally.duplicates:
        failures.append(f"{tally.duplicates} pointage(s) créé(s) en double")
    return failures


@events.quitting.add_listener
def _enforce_objectives(environment, **_kwargs):
    limit = int(os.environ.get("LOADTEST_P95_MS", "500"))
    failures = check_objectives(environment.stats, TALLY, limit)
    if TALLY.slow_bursts:
        print(f"Note : {TALLY.slow_bursts} rafale(s) ont dépassé {BURST_WINDOW_S} s.")
    if failures:
        print("Objectifs NON atteints :")
        for failure in failures:
            print(f"  - {failure}")
        environment.process_exit_code = 1
    else:
        print("Objectifs atteints : p95, 0 erreur 5xx, 0 doublon.")


class _LoggedIn(HttpUser):
    """Logs one demo account in and keeps its bearer token."""

    abstract = True

    def on_start(self):
        host_header = os.environ.get("LOADTEST_HOST_HEADER")
        if host_header:
            self.client.headers["Host"] = host_header
        response = self.client.post(
            "/api/v1/auth/login",
            json={
                "email": ACCOUNTS.take(self.environment.runner.target_user_count),
                "password": os.environ["DEMO_PASSWORD"],
            },
            name="POST /auth/login",
        )
        if not response.ok:
            raise StopUser()
        self.client.headers["Authorization"] = f"Bearer {response.json()['access']}"

    def clock_in(self, name):
        return self.client.post("/api/v1/clocks/in", json={"work_mode": "office"}, name=name)


class RushUser(_LoggedIn):
    """Rush hour: logs in, clocks in once, leaves."""

    @task
    def clock_in_once(self):
        self.clock_in(CLOCK_IN)
        raise StopUser()


class AntiDoublonUser(_LoggedIn):
    """Five POST /clocks/in at once: one 201, then the open clock again (200).

    Every user logs in first, then all the bursts leave together: the figures
    are those of the clock-ins, not of the logins they would otherwise overlap.
    """

    logged_in = 0
    all_logged_in = gevent.event.Event()

    def on_start(self):
        super().on_start()
        AntiDoublonUser.logged_in += 1
        if AntiDoublonUser.logged_in >= self.environment.runner.target_user_count:
            AntiDoublonUser.all_logged_in.set()

    @task
    def burst(self):
        AntiDoublonUser.all_logged_in.wait(timeout=LOGIN_WAIT_S)
        started = time.monotonic()
        requests = [
            gevent.spawn(self.clock_in, f"{CLOCK_IN} (doublon)") for _ in range(DUPLICATE_BURST)
        ]
        gevent.joinall(requests)
        if time.monotonic() - started > BURST_WINDOW_S:
            TALLY.slow_bursts += 1
        created = sum(1 for request in requests if request.value.status_code == 201)
        TALLY.duplicates += max(created - 1, 0)
        raise StopUser()


class BrowsingUser(_LoggedIn):
    """Reads their own pages, for the cost of the read endpoints under load."""

    wait_time = between(5, 15)

    @task(3)
    def current_clock(self):
        self.client.get("/api/v1/clocks/me/current", name="GET /clocks/me/current")

    @task(1)
    def history(self):
        self.client.get("/api/v1/clocks/me", name="GET /clocks/me")

    @task(1)
    def summary(self):
        self.client.get("/api/v1/clocks/me/summary", name="GET /clocks/me/summary")
