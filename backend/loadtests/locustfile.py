"""Test de charge : les employés de démo arrivent, se connectent et pointent.

Prérequis : données de démo chargées (python manage.py seed_demo) et stack Docker lancée.
Lancement, depuis la racine du dépôt (cmd) :
    docker run --rm --network t-dev-700-par-7-1-time_manager-73_default -v "%cd%\backend\loadtests:/mnt/loadtests" locustio/locust:2.37.0 -f /mnt/loadtests/locustfile.py --headless -u 600 -r 10 -t 2m --host http://nginx --html /mnt/loadtests/report.html
        -v "%cd%\\backend\\loadtests:/mnt/loadtests" locustio/locust:2.37.0
        -f /mnt/loadtests/locustfile.py --headless -u 600 -r 10 -t 2m --host http://nginx
"""

import itertools

from locust import HttpUser, between, task

DEMO_DOMAIN = "demo.primebank.test"
DEMO_PASSWORD = "Demo-PrimeBank-2026"
DEMO_ACCOUNTS = 599  # user001 à user599, créés par seed_demo

_next_account = itertools.count()


class Employee(HttpUser):
    """Un employé : connexion, pointage d'arrivée, puis consultation de son espace."""

    wait_time = between(5, 15)

    def on_start(self):
        number = next(_next_account) % DEMO_ACCOUNTS + 1
        response = self.client.post(
            "/api/v1/auth/login",
            json={"email": f"user{number:03d}@{DEMO_DOMAIN}", "password": DEMO_PASSWORD},
            name="POST /auth/login",
        )
        if response.status_code != 200:
            # Échec compté par Locust ; sans jeton, les requêtes suivantes seront des 401.
            return
        self.client.headers["Authorization"] = f"Bearer {response.json()['access']}"
        with self.client.post(
            "/api/v1/clocks/in",
            json={"work_mode": "office"},
            name="POST /clocks/in",
            catch_response=True,
        ) as clock_in:
            # 201 = pointage ouvert, 200 = déjà ouvert (double clic) : les deux sont normaux.
            if clock_in.status_code in (200, 201):
                clock_in.success()

    @task(3)
    def current_clock(self):
        self.client.get("/api/v1/clocks/me/current", name="GET /clocks/me/current")

    @task(1)
    def history(self):
        self.client.get("/api/v1/clocks/me", name="GET /clocks/me")

    @task(1)
    def summary(self):
        self.client.get("/api/v1/clocks/me/summary", name="GET /clocks/me/summary")
