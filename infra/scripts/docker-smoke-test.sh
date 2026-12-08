#!/usr/bin/env bash
# Starts docker-compose.yml from already-built images and checks that the instance works:
# migrations ran, web and worker are healthy, pages render, and sign-up reaches the database.
#
#   docker build -f apps/web/Dockerfile -t ghcr.io/leadgrep/leadgrep-web:ci .
#   docker build -f apps/worker/Dockerfile -t ghcr.io/leadgrep/leadgrep-worker:ci .
#   LEADGREP_VERSION=ci bash infra/scripts/docker-smoke-test.sh
#
# LEADGREP_VERSION selects the image tag (default: the release docker-compose.yml names, which
# Compose pulls when it is not present locally).
# It runs as a separate Compose project ("leadgrep-smoke") with generated secrets and no AI or
# provider keys, ignores the repository's .env, and removes its containers and volumes on exit.
set -euo pipefail

cd "$(dirname "$0")/../.."

PROJECT=leadgrep-smoke
WEB_PORT="${SMOKE_WEB_PORT:-3080}"
APP_URL="http://localhost:${WEB_PORT}"
WORK_DIR="$(mktemp -d)"
ENV_FILE="${WORK_DIR}/smoke.env"
COOKIES="${WORK_DIR}/cookies.txt"

cat >"$ENV_FILE" <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 24)
AUTH_SECRET=$(openssl rand -base64 32)
ENCRYPTION_KEY=$(openssl rand -base64 32)
APP_URL=${APP_URL}
WEB_PORT=${WEB_PORT}
LEADGREP_VERSION=${LEADGREP_VERSION:-}
EOF

compose() {
  docker compose --project-name "$PROJECT" --env-file "$ENV_FILE" --file docker-compose.yml "$@"
}

cleanup() {
  local status=$?
  if [ "$status" -ne 0 ]; then
    echo "--- Smoke test failed; service logs:" >&2
    compose ps --all >&2 || true
    compose logs --no-color >&2 || true
  fi
  compose down --volumes --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
  exit "$status"
}
trap cleanup EXIT

step() { printf '\n==> %s\n' "$*"; }
fail() {
  echo "FAIL: $*" >&2
  exit 1
}

step "Starting the stack (images must already be built)"
compose up --detach --no-build --wait --wait-timeout 180 web worker

step "migrate exited successfully"
migrate_exit="$(docker inspect --format '{{.State.ExitCode}}' "$(compose ps --all --quiet migrate)")"
[ "$migrate_exit" = "0" ] || fail "migrate exited with $migrate_exit"

step "GET /api/health"
curl --fail --silent --show-error "${APP_URL}/api/health"
echo

step "Worker health (PostgreSQL and Redis reachable)"
worker_health="$(compose exec -T worker wget -qO- http://127.0.0.1:3001/health)"
echo "$worker_health"
echo "$worker_health" | grep -q '"status":"ok"' || fail "worker is not healthy"

step "Pages render"
for path in / /sign-in /sign-up; do
  status="$(curl --silent --output /dev/null --write-out '%{http_code}' "${APP_URL}${path}")"
  echo "${path} -> ${status}"
  [ "$status" = "200" ] || fail "${path} returned ${status}"
done

step "/w redirects to a relative /sign-in (not the container's bind address)"
location="$(curl --silent --output /dev/null --write-out '%{redirect_url}' "${APP_URL}/w")"
echo "Location resolves to ${location}"
[ "$location" = "${APP_URL}/sign-in" ] || fail "unexpected redirect: ${location}"

step "Sign up and read the session back"
email="smoke-$(date +%s)@example.test"
curl --fail --silent --show-error --output /dev/null \
  --cookie-jar "$COOKIES" \
  --header "content-type: application/json" \
  --header "origin: ${APP_URL}" \
  --data "{\"name\":\"Smoke Test\",\"email\":\"${email}\",\"password\":\"correct horse battery staple\"}" \
  "${APP_URL}/api/auth/sign-up/email"
me="$(curl --fail --silent --show-error --cookie "$COOKIES" "${APP_URL}/api/v1/me")"
echo "$me"
echo "$me" | grep -q "\"email\":\"${email}\"" || fail "/api/v1/me did not return the new user"

step "Smoke test passed"
