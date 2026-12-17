#!/usr/bin/env bash
# External test environment: students join from other networks through the lab's homeserver.
#
#   bash docker/external/external.sh render   # writes the server's files to docker/external/out/
#   bash docker/external/external.sh start    # opens the SSH tunnel and runs MoniBot on this machine
#
# Nothing here changes the server: README.md in this folder has the installation steps.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
OUT="$HERE/out"

fail() { echo "FAIL $1" >&2; exit 1; }

# Reads one KEY=value without sourcing the file (values may contain unquoted spaces).
value() {
  local found
  found="$(grep -E "^$2=" "$1" | tail -1 | cut -d= -f2-)" || true
  [ -n "$found" ] || fail "$2 is not set in $1"
  printf '%s' "$found"
}
external() { value "$HERE/external.env" "$1"; }
secret() { value "$ROOT/.env" "$1"; }

[ -f "$HERE/external.env" ] || fail "copy docker/external/external.env.example to external.env first"
[ -f "$ROOT/.env" ] || fail ".env not found in $ROOT"

livekit_cloud_url() {
  local url
  url="$(secret LIVEKIT_URL)"
  case "$url" in
    wss://*) printf '%s' "$url" ;;
    *) fail "LIVEKIT_URL must be the LiveKit Cloud address (wss://...): browsers connect to it" ;;
  esac
}

render() {
  local server matrix call jwt livekit
  server="$(external MATRIX_SERVER_NAME)"
  matrix="$(external MATRIX_URL)"
  call="$(external ELEMENT_CALL_URL)"
  jwt="$(external LK_JWT_URL)"
  livekit="$(livekit_cloud_url)"
  # The files hold secrets.
  umask 077
  rm -rf "$OUT"
  mkdir -p "$OUT/synapse" "$OUT/services"

  # The tunnel ends on the server itself, so Synapse reaches the API without leaving it.
  MATRIX_BOT_USER_ID="@monibot:$server" MONIBOT_API_URL=http://127.0.0.1:3101/api/matrix \
    MATRIX_AS_TOKEN="$(secret MATRIX_AS_TOKEN)" MATRIX_WEBHOOK_SECRET="$(secret MATRIX_WEBHOOK_SECRET)" \
    sh "$ROOT/docker/synapse/render-appservice.sh" > "$OUT/synapse/monibot-appservice.yaml"
  sed -e "s|__MATRIX_URL__|$matrix|" -e "s|__LK_JWT_URL__|$jwt|" \
    "$HERE/synapse-monibot.template.yaml" > "$OUT/synapse/monibot.yaml"

  cp "$HERE/docker-compose.yml" "$OUT/services/"
  cat > "$OUT/services/element-call.json" <<JSON
{
  "default_server_config": {
    "m.homeserver": { "base_url": "$matrix", "server_name": "$server" }
  },
  "livekit": { "livekit_service_url": "$jwt" },
  "matrix_rtc_mode": "compatibility"
}
JSON
  # Mounted into a container that runs as another user; it holds no secrets.
  chmod 644 "$OUT/services/element-call.json"
  cat > "$OUT/services/lk-jwt.env" <<ENV
LIVEKIT_JWT_BIND=:8080
LIVEKIT_URL=$livekit
LIVEKIT_KEY=$(secret LIVEKIT_API_KEY)
LIVEKIT_SECRET=$(secret LIVEKIT_API_SECRET)
LIVEKIT_FULL_ACCESS_HOMESERVERS=$server
ENV
  echo "Server files written to docker/external/out/ (they contain secrets: never commit or share them)"
  echo "Element Call will be served at $call"
}

TUNNEL_PID=""
stop_tunnel() { [ -z "$TUNNEL_PID" ] || kill "$TUNNEL_PID" 2>/dev/null || true; }

start() {
  local monibot
  monibot="$(external MONIBOT_URL)"
  # Set here instead of in .env, so that local development keeps its own addresses.
  export WEB_ORIGIN="$monibot" BETTER_AUTH_URL="$monibot"
  export MATRIX_HOMESERVER_URL MATRIX_PUBLIC_URL ELEMENT_CALL_URL MATRIX_BOT_USER_ID LIVEKIT_PUBLIC_URL
  MATRIX_HOMESERVER_URL="$(external MATRIX_INTERNAL_URL)"
  MATRIX_PUBLIC_URL="$(external MATRIX_URL)"
  ELEMENT_CALL_URL="$(external ELEMENT_CALL_URL)"
  MATRIX_BOT_USER_ID="@monibot:$(external MATRIX_SERVER_NAME)"
  LIVEKIT_PUBLIC_URL="$(livekit_cloud_url)"
  # `debug` makes the LiveKit Agents SDK log transcripts.
  export LOG_LEVEL=info

  curl -fsS -m 5 -o /dev/null "$MATRIX_HOMESERVER_URL/_matrix/client/versions" \
    || fail "cannot reach Synapse at $MATRIX_HOMESERVER_URL (is the VPN up?)"
  curl -fsS -m 5 -o /dev/null "$(secret OLLAMA_BASE_URL)/api/version" \
    || fail "Ollama is not running: start the local containers with `bun run up`, then Ctrl+C"
  curl -fsS -m 5 -o /dev/null "$(secret SPEACHES_BASE_URL)/health" || fail "speaches is not running"

  # 3100: the site, published by the web-tunnel container. 3101: the API, for Synapse only.
  ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 \
    -R 127.0.0.1:3100:127.0.0.1:3000 -R 127.0.0.1:3101:127.0.0.1:3001 "$(external SERVER_SSH)" &
  TUNNEL_PID=$!
  trap stop_tunnel EXIT
  sleep 3
  kill -0 "$TUNNEL_PID" 2>/dev/null || fail "the SSH tunnel did not open"
  echo "MoniBot will be online at $monibot until you press Ctrl+C"
  cd "$ROOT"
  bunx turbo run start --env-mode=loose \
    --filter=@monibot/web --filter=@monibot/api --filter=@monibot/agent-worker
}

case "${1:-}" in
  render) render ;;
  start) start ;;
  *) echo "Usage: $0 render|start" >&2; exit 2 ;;
esac
