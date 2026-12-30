#!/usr/bin/env bash
# Web panel for Synapse (users, rooms, devices), reachable only from this machine:
#
#   bun run panel   # http://localhost:8095, until Ctrl+C
#
# http://localhost:8008 is the local Synapse. http://localhost:8018 is the external test's, through
# an SSH tunnel: its admin API is never published. README.md (Synapse panel) creates the account.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# On macOS, always Docker (OrbStack), like monibot.sh.
RUNTIME="${CONTAINER_RUNTIME:-$([ "$(uname -s)" != Darwin ] && command -v podman >/dev/null && echo podman || echo docker)}"
EXTERNAL="$ROOT/docker/external/external.env"

fail() { echo "  FAIL $1" >&2; exit 1; }
compose() { "$RUNTIME" compose -f "$ROOT/docker/docker-compose.yml" --env-file "$ROOT/.env" --profile panel "$@"; }
answers() { curl -fsS -m 3 -o /dev/null "$1/_matrix/client/versions" 2>/dev/null; }

TUNNEL_PID=""
stop() {
  [ -z "$TUNNEL_PID" ] || kill "$TUNNEL_PID" 2>/dev/null || true
  compose rm -sf panel >/dev/null 2>&1 || true
}

[ -f "$ROOT/.env" ] || fail ".env not found in $ROOT"
trap stop EXIT
trap 'exit 0' INT TERM

# `external.sh start` already opens this tunnel while it runs.
if [ -f "$EXTERNAL" ] && ! answers http://localhost:8018; then
  host="$(grep -E '^SERVER_SSH=' "$EXTERNAL" | tail -1 | cut -d= -f2-)"
  ssh -N -o ExitOnForwardFailure=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 \
    -L 127.0.0.1:8018:127.0.0.1:8018 "$host" &
  TUNNEL_PID=$!
  for _ in $(seq 1 24); do
    answers http://localhost:8018 && break
    kill -0 "$TUNNEL_PID" 2>/dev/null || break
    sleep 0.5
  done
fi

compose up -d --no-deps --quiet-pull --wait panel >/dev/null 2>&1 || fail "the panel did not start"
for url in http://localhost:8008 http://localhost:8018; do
  if answers "$url"; then echo "  ok  Synapse at $url"; else echo "  ..  no Synapse at $url"; fi
done
echo "Panel at http://localhost:8095; Ctrl+C closes it."
while :; do sleep 3600 & wait $!; done
