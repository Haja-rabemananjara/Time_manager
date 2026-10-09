"""Configuration Gunicorn de Time Manager.

Chaque valeur peut être ajustée par variable d'environnement, sans reconstruire l'image.
Calibrage : 2 x CPU + 1 workers, 4 threads chacun. Sur 4 vCPU : 9 workers x 4 threads,
soit 36 requêtes traitées en parallèle, largement assez pour le pic du matin.
"""

import multiprocessing
import os

bind = os.getenv("GUNICORN_BIND", "0.0.0.0:8000")

workers = int(os.getenv("GUNICORN_WORKERS", multiprocessing.cpu_count() * 2 + 1))
worker_class = "gthread"
threads = int(os.getenv("GUNICORN_THREADS", "4"))

# Une requête bloquée plus de 30 s est tuée ; les workers sont recyclés
# régulièrement pour éviter les fuites mémoire sur la durée.
timeout = int(os.getenv("GUNICORN_TIMEOUT", "30"))
graceful_timeout = 30
keepalive = 5
max_requests = 1000
max_requests_jitter = 100

# /tmp peut être lent dans un conteneur : les fichiers de battement des workers vont en mémoire.
worker_tmp_dir = "/dev/shm"

# Journaux sur la sortie standard, lus par `docker compose logs`.
accesslog = "-"
errorlog = "-"
loglevel = os.getenv("GUNICORN_LOG_LEVEL", "info")

# Nginx est devant : faire confiance à ses en-têtes X-Forwarded-*.
forwarded_allow_ips = "*"
