"""Load tests for clock-ins: rush, duplicate burst, and clock-in without login.

Reads the accounts written by seed_demo, so it never has to guess an address:
    python manage.py seed_demo --reset --accounts-file loadtests/accounts.txt

Only the standard library and what the locust image already ships are imported
here, because this file runs inside locustio/locust, not inside Django.

ClockOnlyUser needs tokens prepared first, from the host:
    DEMO_PASSWORD=... LOADTEST_HOST=http://localhost:8000 python locustfile.py

Then, from the root of the repository, all on one line:
    docker run --rm --network t-dev-700-par-7-1-time_manager-73_default
        -v "$PWD/backend/loadtests:/mnt/loadtests" locustio/locust:2.37.0
        -f /mnt/loadtests/locustfile.py ClockUser --headless -u 600 -r 60 -t 2m
        --host http://nginx --html /mnt/loadtests/report.html
"""

import itertools
import json
import os
import threading

import requests
from locust import HttpUser, between, task
from locust.exception import StopUser

HERE = os.path.dirname(__file__)
ACCOUNTS_PATH = os.path.join(HERE, "accounts.txt")
TOKENS_PATH = os.path.join(HERE, "tokens.json")

PASSWORD = os.environ.get("DEMO_PASSWORD", default="Demo-PrimeBank-2026")
HOST = os.environ.get("LOADTEST_HOST", "http://nginx")


def _read_accounts():
    """Addresses written by seed_demo, one per line."""
    with open(ACCOUNTS_PATH, encoding="utf-8") as handle:
        return [line.strip() for line in handle if line.strip()]


ACCOUNTS = _read_accounts()

_counter = itertools.count()
_lock = threading.Lock()


def next_account():
    """One account per simulated user: the rate limit counts per user."""
    with _lock:
        return ACCOUNTS[next(_counter) % len(ACCOUNTS)]


def get_tokens(host=HOST):
    """Logs every account in once and returns {email: {"access", "refresh"}}."""
    tokens = {}
    for email in ACCOUNTS:
        response = requests.post(
            f"{host}/api/v1/auth/login",
            json={"email": email, "password": PASSWORD},
            timeout=60,
        )
        response.raise_for_status()
        data = response.json()
        tokens[email] = {"access": data["access"], "refresh": data["refresh"]}
    return tokens


def refresh_access(email, host=HOST):
    """Renews the access of one account and keeps the new refresh.

    Refresh tokens are consumed, so tokens.json has to be regenerated before
    every run that uses it.
    """
    pair = TOKENS.get(email)
    if pair is None:
        return None
    response = requests.post(
        f"{host}/api/v1/auth/refresh",
        json={"refresh": pair["refresh"]},
        timeout=60,
    )
    if not response.ok:
        return None
    data = response.json()
    pair["access"] = data["access"]
    pair["refresh"] = data.get("refresh", pair["refresh"])
    return pair["access"]


if os.path.exists(TOKENS_PATH):
    with open(TOKENS_PATH, encoding="utf-8") as handle:
        TOKENS = json.load(handle)
else:
    TOKENS = {}


class _LoggedIn(HttpUser):
    """Logs one demo account in and keeps its bearer token."""

    abstract = True

    def on_start(self):
        response = self.client.post(
            "/api/v1/auth/login",
            json={"email": next_account(), "password": PASSWORD},
            name="POST /auth/login",
        )
        token = response.json().get("access") if response.ok else None
        self.headers = {"Authorization": f"Bearer {token}"} if token else {}


class ClockUser(_LoggedIn):
    """Rush hour: everybody logs in, then clocks in."""

    wait_time = between(0.5, 1.5)

    @task
    def clock_in(self):
        self.client.post(
            "/api/v1/clocks/in",
            json={"work_mode": "office"},
            headers=self.headers,
            name="POST /clocks/in",
        )


class AntiDoublonUser(_LoggedIn):
    """Five POST /clocks/in in a row, to prove no second clock-in is opened."""

    wait_time = between(0, 0)

    @task
    def burst(self):
        for _ in range(5):
            self.client.post(
                "/api/v1/clocks/in",
                json={"work_mode": "office"},
                headers=self.headers,
                name="POST /clocks/in (doublon)",
            )


class ClockOnlyUser(HttpUser):
    """Clocks in with a prepared token, so the login cost stays out of the figures."""

    wait_time = between(0, 0)

    def on_start(self):
        token = refresh_access(next_account())
        self.headers = {"Authorization": f"Bearer {token}"} if token else {}

    @task
    def clock_in_once(self):
        self.client.post(
            "/api/v1/clocks/in",
            json={"work_mode": "office"},
            headers=self.headers,
            name="POST /clocks/in (sans login)",
        )
        raise StopUser()


class BrowsingUser(_LoggedIn):
    """Reads his own pages, for the cost of the read endpoints under load."""

    wait_time = between(5, 15)

    @task(3)
    def current_clock(self):
        self.client.get(
            "/api/v1/clocks/me/current",
            headers=self.headers,
            name="GET /clocks/me/current",
        )

    @task(1)
    def history(self):
        self.client.get("/api/v1/clocks/me", headers=self.headers, name="GET /clocks/me")

    @task(1)
    def summary(self):
        self.client.get(
            "/api/v1/clocks/me/summary",
            headers=self.headers,
            name="GET /clocks/me/summary",
        )


if __name__ == "__main__":
    with open(TOKENS_PATH, "w", encoding="utf-8") as handle:
        json.dump(get_tokens(), handle)
    print(f"{len(ACCOUNTS)} jetons écrits dans {TOKENS_PATH}.")
