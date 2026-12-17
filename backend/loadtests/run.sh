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
set -eu

cd "$(dirname "$0")/../.."

SCENARIO="${1:-}"
case "$SCENARIO" in
  pic)     CLASS=RushUser;        USERS=600;  RATE=60;   DURATION=2m ;;
  etendu)  CLASS=RushUser;        USERS=4000; RATE=6.67; DURATION=11m ;;
  doublon) CLASS=AntiDoublonUser; USERS=100;  RATE=100;  DURATION=1m ;;
  *) echo "Usage : $0 pic|etendu|doublon" >&2; exit 2 ;;
esac

# 4300 accounts give a bit more than 4000 employees once admins and managers
# are taken out, enough for the largest scenario.
SEED_USERS="${SEED_USERS:-4300}"
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.loadtest.yml"
# seed_demo refuses any database host but a local one: it talks to PostgreSQL
# directly, not through PgBouncer.
MANAGE="$COMPOSE exec -T -e POSTGRES_HOST=db backend python manage.py"

$COMPOSE up -d --build --wait db redis pgbouncer backend nginx

$MANAGE seed_demo --reset --users "$SEED_USERS" --weeks 1 --accounts-file /tmp/accounts.txt
$COMPOSE cp backend:/tmp/accounts.txt backend/loadtests/accounts.txt

mkdir -p backend/loadtests/results
START="$(date -u +%Y-%m-%dT%H:%M:%S+00:00)"
status=0
$COMPOSE --profile loadtest run --rm locust "$CLASS" \
  -u "$USERS" -r "$RATE" -t "$DURATION" --stop-timeout 30 \
  --csv "results/$SCENARIO" --html "results/$SCENARIO.html" || status=$?

$MANAGE check_open_clocks --since "$START" || status=1
exit "$status"
