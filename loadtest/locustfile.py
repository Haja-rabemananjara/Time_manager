import itertools
import json
import os
import threading

import requests
from locust import HttpUser, between, task
from locust.exception import StopUser

PASSWORD = "LoadTest123!"
TOKENS_PATH = os.path.join(os.path.dirname(__file__), "tokens.json")
_counter = itertools.count()
_lock = threading.Lock()


def next_index():
    with _lock:
        return next(_counter) % 600


def get_tokens(host="http://localhost:8000"):
    """Connecte chaque compte loadtest0..599 une fois et renvoie {email: {"access", "refresh"}}."""
    tokens = {}
    for i in range(600):
        email = f"loadtest{i}@primebank.com"
        response = requests.post(
            f"{host}/api/v1/auth/login",
            json={"email": email, "password": PASSWORD},
            timeout=60,
        )
        response.raise_for_status()
        data = response.json()
        tokens[email] = {"access": data["access"], "refresh": data["refresh"]}
    return tokens


def refresh_access(email, host="http://localhost:8000"):
    """Renouvelle l'access d'un compte juste avant son pointage, et garde le nouveau refresh."""
    pair = TOKENS[email]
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
    with open(TOKENS_PATH, encoding="utf-8") as f:
        TOKENS = json.load(f)
else:
    TOKENS = {}


class ClockUser(HttpUser):
    """Un employé qui se connecte puis pointe son arrivée (rush)."""

    wait_time = between(0.5, 1.5)

    def on_start(self):
        email = f"loadtest{next_index()}@primebank.com"
        response = self.client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": PASSWORD},
            name="login",
        )
        token = response.json().get("access") if response.ok else None
        self.headers = {"Authorization": f"Bearer {token}"} if token else {}

    @task
    def clock_in(self):
        self.client.post(
            "/api/v1/clocks/in",
            json={"work_mode": "office"},
            headers=self.headers,
            name="POST /clocks/in",
        )


class AntiDoublonUser(HttpUser):
    """Chaque utilisateur envoie 5 POST /clocks/in en rafale."""

    wait_time = between(0, 0)

    def on_start(self):
        email = f"loadtest{next_index()}@primebank.com"
        response = self.client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": PASSWORD},
            name="login",
        )
        token = response.json().get("access") if response.ok else None
        self.headers = {"Authorization": f"Bearer {token}"} if token else {}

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
    """Pointe avec un token précalculé, sans login pendant la charge."""

    wait_time = between(0, 0)

    def on_start(self):
        email = f"loadtest{next_index()}@primebank.com"
        token = refresh_access(email)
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


if __name__ == "__main__":
    with open(TOKENS_PATH, "w", encoding="utf-8") as f:
        json.dump(get_tokens(), f)
