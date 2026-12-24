#!/usr/bin/env bash
# Test deployment on Railway. The services are defined in .railway/railway.ts; README.md in this
# folder has the order of these steps.
#
#   bash docker/railway/railway.sh plan      # shows what would change; changes nothing
#   bash docker/railway/railway.sh apply     # creates or changes the services (asks first)
#   bash docker/railway/railway.sh secrets   # copies the LiveKit and LLM settings from .env
#   bash docker/railway/railway.sh domains   # gives the four public services their addresses
#   bash docker/railway/railway.sh deploy    # builds this checkout on Railway and starts it
#   bash docker/railway/railway.sh stop      # stops every service after a test session (no usage)
#   bash docker/railway/railway.sh start     # starts them again before the next one
#   bash docker/railway/railway.sh status    # what is running
#
# ENV_FILE=/path/to/.env uses another file than the repository's.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"
RUNTIME="${CONTAINER_RUNTIME:-podman}"
export PATH="$PATH:$HOME/.railway/bin"
cd "$ROOT"

fail() { echo "FAIL $1" >&2; exit 1; }

command -v railway >/dev/null || fail "Railway CLI not found: https://docs.railway.com/cli"

SHIM=""
trap '[ -z "$SHIM" ] || rm -rf "$SHIM"' EXIT

# The CLI evaluates railway.ts with Node, which this project does not otherwise need (Bun does not
# work for it). Without Node, this runs it in a container that sees the repository and the CLI only.
ensure_node() {
  command -v node >/dev/null && return 0
  local cli_dir
  cli_dir="$(dirname "$(readlink -f "$(command -v railway)")")"
  SHIM="$(mktemp -d)"
  cat > "$SHIM/node" <<NODE
#!/bin/sh
exec "$RUNTIME" run --rm -i --network none -e PATH=/opt/railway:/usr/local/bin:/usr/bin:/bin \\
  -e HOME=/tmp -e _=/opt/railway/railway -v "$cli_dir:/opt/railway:ro" -v "$ROOT:$ROOT:ro" \\
  -w "$ROOT" docker.io/library/node:22-bookworm-slim node "\$@"
NODE
  chmod +x "$SHIM/node"
  export PATH="$SHIM:$PATH"
}

secrets() {
  [ -f "$ENV_FILE" ] || fail "$ENV_FILE not found"
  local key value
  for key in LIVEKIT_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET LLM_BASE_URL LLM_API_KEY LLM_MODEL LLM_REASONING_EFFORT; do
    value="$(grep -E "^$key=" "$ENV_FILE" | tail -1 | cut -d= -f2-)" || true
    if [ -z "$value" ]; then
      [ "$key" = LLM_REASONING_EFFORT ] || fail "$key is not set in $ENV_FILE"
      # Kept, the value of an earlier model would go on being sent to this one. The CLI refuses an
      # empty value through stdin, and this one is no secret.
      railway variable set --service api --skip-deploys "$key=" >/dev/null
      echo "  ok  $key (cleared: not set in $ENV_FILE)"
      continue
    fi
    if [ "$key" = LIVEKIT_URL ] && [ "${value#wss://}" = "$value" ]; then
      fail "LIVEKIT_URL must be the LiveKit Cloud address (wss://...): browsers connect to it"
    fi
    # Through stdin: command arguments are visible to other users.
    printf '%s' "$value" | railway variable set --service api --skip-deploys --stdin "$key" >/dev/null
    echo "  ok  $key"
  done
}

domains() {
  local entry service
  for entry in web:3000 synapse:8008 element-call:8080 lk-jwt-service:8080; do
    service="${entry%%:*}"
    # A second domain would change the addresses that the other services refer to.
    if railway domain list --service "$service" --json | grep -q '\.up\.railway\.app'; then
      echo "  ok  $service already has a domain"
    else
      railway domain --service "$service" --port "${entry##*:}"
    fi
  done
}

deploy() {
  local service result=0
  # Not built here, so nothing below would bring it back after a `stop`, and the API needs it.
  start_if_stopped postgres || result=$?
  [ "$result" != 2 ] || fail "postgres: no deployment that ran was found, and the API needs it. Check it with: bash docker/railway/railway.sh status"
  # Recorded with each session: `railway up` sends the files, not their Git history.
  git describe --always --dirty --exclude='*' \
    | railway variable set --service agent-worker --skip-deploys --stdin APP_COMMIT >/dev/null
  for service in ollama speaches synapse element-call api web agent-worker; do
    echo "▸ $service"
    railway up --service "$service" --detach
  done
  # On the first deploy it started before the domains and the credentials existed.
  start_if_stopped lk-jwt-service || railway redeploy --service lk-jwt-service --yes
  echo "Follow the builds with: railway service list"
}

# Data services first, so the API finds the database and Synapse when it starts.
ALL_SERVICES="postgres ollama speaches synapse lk-jwt-service element-call api web agent-worker"

stop() {
  local service output failed=""
  for service in $ALL_SERVICES; do
    # Volumes belong to the service, not to the deployment, so the data stays.
    if output="$(railway down --service "$service" --yes 2>&1)"; then
      echo "  stopped  $service"
    elif grep -qi "no deployment" <<<"$output" || is_removed "$service"; then
      echo "  --       $service (nothing running)"
    else
      echo "  FAIL     $service: $output" >&2
      failed="$failed $service"
    fi
  done
  [ -z "$failed" ] || fail "may still be running, and billed:$failed. Run stop again or check the panel"
  echo "Running: none. The agent worker may take up to 2 minutes to finish its sessions."
}

# `railway redeploy` only finds a deployment that is still up, so this asks the API to redeploy the
# newest one that ran, removed by `stop` or not, with the image it already built.
last_good_deployment() {
  railway deployment list --service "$1" --json \
    | jq -r '[.[] | select(.status == "SUCCESS" or .status == "REMOVED")] | sort_by(.createdAt) | last
      | if . == null then "" else "\(.status) \(.id)" end'
}

# Whether the newest deployment that ran is known to be down.
is_removed() {
  local found
  found="$(last_good_deployment "$1" 2>/dev/null)" && [ "${found%% *}" = REMOVED ]
}

# Prints what it found. Returns 1 when the service runs already, 2 when it never ran.
start_if_stopped() {
  local service="$1" found="" attempt
  command -v jq >/dev/null || fail "jq not found"
  # The CLI sometimes returns an empty list right after a burst of calls.
  for attempt in 1 2 3; do
    found="$(last_good_deployment "$service" || true)"
    [ -z "$found" ] || break
    sleep "$attempt"
  done
  case "${found%% *}" in
    SUCCESS)
      echo "  running  $service"
      return 1
      ;;
    REMOVED)
      railway api "mutation { deploymentRedeploy(id: \"${found#* }\", usePreviousImageTag: true) { id } }" >/dev/null \
        || fail "$service could not be started"
      echo "  started  $service"
      ;;
    *) return 2 ;;
  esac
}

start() {
  local service result failed=""
  for service in $ALL_SERVICES; do
    result=0
    start_if_stopped "$service" || result=$?
    if [ "$result" = 2 ]; then
      echo "  FAIL     $service: no deployment that ran (deploy it with bash docker/railway/railway.sh deploy)"
      failed="$failed $service"
    fi
  done
  [ -z "$failed" ] || fail "not started:$failed"
  echo "Follow them with: bash docker/railway/railway.sh status"
}

status() {
  local service
  for service in $ALL_SERVICES; do
    printf '%-16s ' "$service"
    railway service status --service "$service" 2>&1 | tr '\n' ' '
    echo
  done
}

case "${1:-}" in
  plan | apply) ensure_node; railway config "$@" ;;
  secrets) secrets ;;
  domains) domains ;;
  deploy) deploy ;;
  stop) stop ;;
  start) start ;;
  status) status ;;
  *) echo "Usage: $0 plan|apply|secrets|domains|deploy|stop|start|status" >&2; exit 2 ;;
esac
