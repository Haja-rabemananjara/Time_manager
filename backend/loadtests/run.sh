#!/usr/bin/env sh
# Runs one load test scenario of ticket #74 against the local stack.
#
#   backend/loadtests/run.sh pic       600 users clock in within 10 s
#   backend/loadtests/run.sh etendu    4000 users clock in within 10 min
#   backend/loadtests/run.sh doublon   100 users send 5 POST /clocks/in in 1 s
#
# Needs .env at the root of the repository, with DEMO_PASSWORD set. Every run
# starts from a fresh seed, so no scenario inherits the clocks of the one before.
# Results land in backend/loadtests/results/<scenario>*.csv and <scenario>.html.
# Exits 1 if an objective is missed or a duplicate clock-in is found.
# Remove the stack afterwards with:
#   docker compose -p tm-loadtest -f docker-compose.yml -f docker-compose.loadtest.yml \
#     --profile loadtest down -v
set -eu
# Git Bash on Windows rewrites /tmp/... arguments into Windows paths, which mean
# nothing inside the container. No effect elsewhere.
export MSYS_NO_PATHCONV=1

cd "$(dirname "$0")/../.."

SCENARIO="${1:-}"
case "$SCENARIO" in
  pic)     CLASS=RushUser;        USERS=600;  RATE=60;   DURATION=2m ;;
  etendu)  CLASS=RushUser;        USERS=4000; RATE=6.67; DURATION=11m ;;
  doublon) CLASS=AntiDoublonUser; USERS=100;  RATE=100;  DURATION=3m ;;
  *) echo "Usage : $0 pic|etendu|doublon" >&2; exit 2 ;;
esac

# 4300 accounts give a bit more than 4000 employees once admins and managers
# are taken out, enough for the largest scenario.
SEED_USERS="${SEED_USERS:-4300}"
# Its own project: its own database, and the stack on http://localhost is left
# alone. The CI job gives one name per run.
PROJECT="${LOADTEST_PROJECT:-tm-loadtest}"
COMPOSE="docker compose -p $PROJECT -f docker-compose.yml -f docker-compose.loadtest.yml"
# The backend serves with prod.py, but seed_demo only runs with DEBUG=True and
# a local database host: it uses dev.py and talks to PostgreSQL directly, not
# through PgBouncer. The requests under load still go through prod.py.
MANAGE="$COMPOSE exec -T -e DJANGO_SETTINGS_MODULE=config.settings.dev -e POSTGRES_HOST=db backend python manage.py"

$COMPOSE up -d --build --wait db redis pgbouncer backend nginx

# seed_demo prints the demo password: keep it out of the terminal and the CI logs.
seed_log="$(mktemp)"
$MANAGE seed_demo --reset --users "$SEED_USERS" --weeks 1 --accounts-file /tmp/accounts.txt >"$seed_log"
grep -v "Mot de passe" "$seed_log" || true
rm -f "$seed_log"
$COMPOSE cp backend:/tmp/accounts.txt backend/loadtests/accounts.txt

mkdir -p backend/loadtests/results
START="$(date -u +%Y-%m-%dT%H:%M:%S+00:00)"
status=0
$COMPOSE --profile loadtest run --rm locust "$CLASS" \
  -u "$USERS" -r "$RATE" -t "$DURATION" --stop-timeout 30 \
  --csv "results/$SCENARIO" --html "results/$SCENARIO.html" || status=$?

$MANAGE check_open_clocks --since "$START" || status=1
exit "$status"
