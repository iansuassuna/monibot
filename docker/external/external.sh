#!/usr/bin/env bash
# External test environment: people on the VPN join through a test homeserver on the server, over
# HTTPS.
#
#   bash docker/external/external.sh render   # writes the server's files to docker/external/out/
#   bash docker/external/external.sh start    # opens the SSH tunnel and runs MoniBot on this machine
#
# Nothing here changes the server: README.md in this folder has the installation steps.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
OUT="$HERE/out"
LOG="$ROOT/docker/data/external.log"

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

# shellcheck source=../hosted-llm.sh
. "$ROOT/docker/hosted-llm.sh"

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
  local domain matrix livekit dns_token as_token hs_token
  domain="$(external DOMAIN)"
  matrix="matrix.$domain"
  livekit="$(livekit_cloud_url)"
  dns_token="$(secret CLOUDFLARE_DNS_TOKEN)"
  as_token="$(secret LIVEKIT_AS_TOKEN)"
  hs_token="$(secret LIVEKIT_HS_TOKEN)"
  # The files hold secrets.
  umask 077
  rm -rf "$OUT"
  mkdir -p "$OUT/synapse" "$OUT/caddy"

  # The SSH tunnel ends on the server itself, so Synapse reaches the API without leaving it.
  MATRIX_BOT_USER_ID="@monibot:$matrix" MONIBOT_API_URL=http://127.0.0.1:3101/api/matrix \
    MATRIX_AS_TOKEN="$(secret MATRIX_AS_TOKEN)" MATRIX_WEBHOOK_SECRET="$(secret MATRIX_WEBHOOK_SECRET)" \
    sh "$ROOT/docker/synapse/render-appservice.sh" > "$OUT/synapse/monibot-appservice.yaml"
  MATRIX_SERVER_NAME="$matrix" LK_JWT_URL=http://127.0.0.1:8080 \
    LIVEKIT_AS_TOKEN="$as_token" LIVEKIT_HS_TOKEN="$hs_token" \
    sh "$ROOT/docker/synapse/render-lk-jwt-appservice.sh" > "$OUT/synapse/lk-jwt-appservice.yaml"
  sed -e "s|__DOMAIN__|$domain|g" -e "s|__LIVEKIT_URL__|$livekit|" "$HERE/synapse-homeserver.template.yaml" \
    > "$OUT/synapse/homeserver.yaml"
  cp "$ROOT/docker/synapse/log.config" "$OUT/synapse/"

  cp "$HERE/caddy/Dockerfile" "$HERE/caddy/Caddyfile" "$OUT/caddy/"
  printf 'DOMAIN=%s\nCLOUDFLARE_DNS_TOKEN=%s\n' "$domain" "$dns_token" > "$OUT/caddy.env"

  cp "$HERE/docker-compose.yml" "$OUT/"
  printf 'MATRIX_HOST=%s\n' "$matrix" > "$OUT/.env"
  cat > "$OUT/element-call.json" <<JSON
{
  "default_server_config": {
    "m.homeserver": { "base_url": "https://$matrix", "server_name": "$matrix" }
  },
  "matrix_rtc_mode": "matrix_2_0"
}
JSON
  # Mounted into a container that runs as another user; it holds no secrets.
  chmod 644 "$OUT/element-call.json"
  cat > "$OUT/lk-jwt.env" <<ENV
LIVEKIT_JWT_BIND=:8080
LIVEKIT_URL=$livekit
LIVEKIT_KEY=$(secret LIVEKIT_API_KEY)
LIVEKIT_SECRET=$(secret LIVEKIT_API_SECRET)
LIVEKIT_HS_SERVER_NAME=$matrix
LIVEKIT_AS_TOKEN=$as_token
LIVEKIT_HS_TOKEN=$hs_token
LIVEKIT_SANITY_CHECK_INTERVAL_SECONDS=30
ENV
  echo "Server files written to docker/external/out/ (they contain secrets: never commit or share them)"
}

TUNNEL_PID=""
stop_tunnel() { [ -z "$TUNNEL_PID" ] || kill "$TUNNEL_PID" 2>/dev/null || true; }

start() {
  local domain monibot
  domain="$(external DOMAIN)"
  monibot="https://monibot.$domain"
  # Set here instead of in .env, so that local development keeps its own addresses.
  export WEB_ORIGIN="$monibot" BETTER_AUTH_URL="$monibot"
  export MATRIX_HOMESERVER_URL=http://127.0.0.1:8018 MATRIX_PUBLIC_URL="https://matrix.$domain"
  export ELEMENT_CALL_URL="https://call.$domain" MATRIX_BOT_USER_ID="@monibot:matrix.$domain"
  livekit_cloud_url >/dev/null
  # `debug` makes the LiveKit Agents SDK log transcripts.
  export LOG_LEVEL=info

  curl -fsS -m 5 -o /dev/null "$(secret OLLAMA_BASE_URL)/api/version" \
    || fail "Ollama is not running: start the local containers with 'bun run up', then Ctrl+C"
  curl -fsS -m 5 -o /dev/null "$(secret SPEACHES_BASE_URL)/health" || fail "speaches is not running"
  if uses_hosted_llm; then check_hosted_llm; fi
  uses_local_llm || unload_local_llm "$(secret OLLAMA_BASE_URL)"

  cd "$ROOT"
  bun run db:migrate --env-mode=loose >/dev/null || fail "the database migrations failed"

  # Remote 3100: the site, for Caddy. Remote 3101: the API, for Synapse only.
  # Local 8018: the test Synapse, for the API.
  ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 \
    -R 127.0.0.1:3100:127.0.0.1:3000 -R 127.0.0.1:3101:127.0.0.1:3001 \
    -L 127.0.0.1:8018:127.0.0.1:8018 "$(external SERVER_SSH)" &
  TUNNEL_PID=$!
  trap stop_tunnel EXIT
  sleep 3
  kill -0 "$TUNNEL_PID" 2>/dev/null || fail "the SSH tunnel did not open"
  curl -fsS -m 5 -o /dev/null "$MATRIX_HOMESERVER_URL/_matrix/client/versions" \
    || fail "the test Synapse does not answer on the server (are its containers up?)"
  curl -fsS -m 10 -o /dev/null "$MATRIX_PUBLIC_URL/_matrix/client/versions" \
    || fail "$MATRIX_PUBLIC_URL does not answer: check the VPN, the DNS record and the caddy container"
  # Why a turn was lost is only in the log. `tee -i` outlives Ctrl+C, to record the shutdown too.
  mkdir -p "$(dirname "$LOG")"
  echo "MoniBot will be online for the VPN at $monibot until you press Ctrl+C (log: $LOG)"
  APP_COMMIT="$(git describe --always --dirty --exclude='*' 2>/dev/null || true)" \
    bunx turbo run start --env-mode=loose \
    --filter=@monibot/web --filter=@monibot/api --filter=@monibot/agent-worker 2>&1 | tee -i "$LOG"
}

case "${1:-}" in
  render) render ;;
  start) start ;;
  *) echo "Usage: $0 render|start" >&2; exit 2 ;;
esac
