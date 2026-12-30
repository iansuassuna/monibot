#!/usr/bin/env bash
# Runs MoniBot on this machine, from a cold start, and proves it is ready.
#
#   bun run up     # containers → migrations → warm models → apps → checks → follow the log
#   bun run down   # stops and removes the containers; their data stays in the volumes
#
# Ctrl+C stops the apps (web, API, agent worker) and leaves the containers running, so `bun run dev`
# or another `up` starts fast.
#
# The less obvious steps exist because of failures seen in rehearsal:
# - without a warm-up the first answer pays ~20 s of model loading, and the warm-up must use the
#   agent's own options, or Ollama/speaches load a second copy;
# - call memberships Synapse could not deliver while the API was down wait in its backoff (or,
#   after a Synapse restart, for a new event) before they are retried;
# - Turborepo's strict env mode drops variables set on the command line.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOGS="$ROOT/docker/data"
APP_LOG="$LOGS/apps.log"
OS="$(uname -s)"
# On macOS, Podman's virtual machine keeps host networking to itself: Synapse could not reach the API.
if [ "$OS" = Darwin ]; then DEFAULT_RUNTIME=docker; else DEFAULT_RUNTIME=podman; fi
RUNTIME="${CONTAINER_RUNTIME:-$DEFAULT_RUNTIME}"
API=http://127.0.0.1:3001
SYNAPSE=http://127.0.0.1:8008

fail() { echo "  FAIL $1" >&2; exit 1; }

STEP_STARTED=$SECONDS
step() {
  [ "$STEP_STARTED" = "$SECONDS" ] || echo "  ($((SECONDS - STEP_STARTED)) s)"
  echo
  echo "▸ $1"
  STEP_STARTED=$SECONDS
}

# Reads one KEY=value from .env without sourcing it (values may contain unquoted spaces).
env_value() {
  local value
  value="$(grep -E "^$1=" "$ROOT/.env" | tail -1 | cut -d= -f2-)" || true
  printf '%s' "${value:-$2}"
}

# shellcheck source=local-llm.sh
. "$ROOT/docker/local-llm.sh"

COMPOSE_FILES=(-f "$ROOT/docker/docker-compose.yml")
if [ "$(env_value SPEACHES_GPU 0)" = 1 ]; then
  COMPOSE_FILES+=(-f "$ROOT/docker/docker-compose.gpu.yml")
fi
compose() { "$RUNTIME" compose "${COMPOSE_FILES[@]}" --env-file "$ROOT/.env" "$@"; }

wait_for() {
  local seconds="$1" description="$2"; shift 2
  for _ in $(seq 1 "$seconds"); do
    "$@" >/dev/null 2>&1 && { echo "  ok  $description"; return 0; }
    sleep 1
  done
  fail "$description (see: $RUNTIME compose -f docker/docker-compose.yml --env-file .env logs)"
}
answers() { curl -fsS -m 3 -o /dev/null "$1"; }

# A one-shot container that downloads models: done when it exits with 0.
models_present() {
  local id
  id="$(compose ps -aq "$1")"
  [ "$("$RUNTIME" inspect "$id" --format '{{.State.Status}} {{.State.ExitCode}}')" = "exited 0" ]
}

# Out of memory, the embedding model hangs while loading and Linux kills other programs. Measured on
# 2026-12-25 without Ollama's LLM: 2.9 GB free was not enough, and a call takes about 4.6 GB.
NEEDED_MB=5000

available_mb() {
  if [ "$OS" = Darwin ]; then
    # The percentage macOS itself counts as available (what `memory_pressure` prints).
    echo $(($(sysctl -n hw.memsize) / 1048576 * $(sysctl -n kern.memorystatus_level) / 100))
  else
    awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo
  fi
}

check_memory() {
  local free_mb
  # With the models already loaded, their memory is no longer free, nor needed again.
  if curl -fsS -m 3 http://127.0.0.1:11434/api/ps 2>/dev/null | grep -q '"name"'; then
    return 0
  fi
  free_mb="$(available_mb)"
  if [ "$free_mb" -ge "$NEEDED_MB" ]; then
    echo "  ok  memory: $free_mb MB free"
  elif [ "${SKIP_MEMORY_CHECK:-0}" = 1 ]; then
    echo "  !!  memory: only $free_mb MB free of the $NEEDED_MB MB needed (SKIP_MEMORY_CHECK=1)"
  else
    fail "only $free_mb MB of memory free, and MoniBot needs about $NEEDED_MB MB: close other programs (or run it anyway with SKIP_MEMORY_CHECK=1)"
  fi
}

preflight() {
  step "Pre-checks"
  [ -f "$ROOT/.env" ] || fail ".env not found: cp .env.example .env and fill in the secrets"
  if answers "$API/api/health" 2>/dev/null || answers http://127.0.0.1:3000/ 2>/dev/null; then
    fail "the web or API is already running: stop it first"
  fi
  # Compose talks to Podman through its user socket, which is not enabled by default.
  if [ "$RUNTIME" = podman ] && [ "$OS" != Darwin ]; then
    systemctl --user start podman.socket || fail "could not start podman.socket"
  fi
  "$RUNTIME" info >/dev/null 2>&1 || fail "$RUNTIME does not answer: start it first (on macOS, open OrbStack)"
  if [ "$(env_value SPEACHES_GPU 0)" = 1 ] && [ "$OS" = Darwin ]; then
    fail "SPEACHES_GPU=1 needs an NVIDIA GPU, which a Mac does not have: set SPEACHES_GPU=0 in .env"
  fi
  if [ "$(env_value SPEACHES_GPU 0)" = 1 ] \
    && ! grep -qs nvidia.com/gpu /etc/cdi/*.yaml /etc/cdi/*.json /var/run/cdi/*.yaml /var/run/cdi/*.json; then
    fail "SPEACHES_GPU=1, but containers cannot see the GPU: install nvidia-container-toolkit (README, Speech on the GPU)"
  fi
  warn_ignored_llm_settings
  check_memory
  echo "  ok  LiveKit: $(env_value LIVEKIT_URL '')"
  if uses_local_llm && [ "$(env_value OLLAMA_EMBED_NUM_GPU '')" != "0" ]; then
    echo "  !!  OLLAMA_EMBED_NUM_GPU is not 0: on a small GPU every question evicts the LLM"
    echo "      (answers take 20-30 s). Set OLLAMA_EMBED_NUM_GPU=0 in .env unless the GPU holds both."
  fi
  if [ "$(env_value LOG_LEVEL info)" = debug ]; then
    echo "  ..  .env has LOG_LEVEL=debug: this run uses info"
  fi
}

start_containers() {
  step "Containers (the first run downloads images and about 6 GB of models)"
  compose up -d --quiet-pull >"$LOGS/containers.log" 2>&1 \
    || { tail -5 "$LOGS/containers.log" >&2; fail "containers did not start (see $LOGS/containers.log)"; }
  wait_for 60 "Postgres" compose exec -T postgres pg_isready -U monibot -d monibot
  wait_for 60 "LiveKit (local) :7880" answers http://127.0.0.1:7880
  wait_for 60 "Synapse :8008" answers "$SYNAPSE/_matrix/client/versions"
  wait_for 60 "lk-jwt-service :8080" answers http://127.0.0.1:8080/healthz
  wait_for 60 "Element Call :8090" answers http://127.0.0.1:8090/config.json
  wait_for 3600 "Ollama models" models_present ollama-init
  wait_for 1800 "speaches models" models_present speaches-init
  (cd "$ROOT" && bun run db:migrate --env-mode=loose) >"$LOGS/migrate.log" 2>&1 \
    || fail "migrations failed (see $LOGS/migrate.log)"
  echo "  ok  database migrations"
}

warm_models() {
  step "Warming the models"
  local llm tts stt
  llm="$(env_value OLLAMA_LLM_MODEL llama3.1:8b)"
  tts="$(env_value TTS_MODEL speaches-ai/piper-pt_BR-faber-medium)"
  stt="$(env_value WHISPER_MODEL Systran/faster-whisper-small)"
  if ! uses_local_llm; then
    unload_local_llm http://127.0.0.1:11434
  else
    curl -fsS -m 300 -o /dev/null http://127.0.0.1:11434/api/generate \
      -d "{\"model\":\"$llm\",\"prompt\":\"ok\",\"stream\":false,\"keep_alive\":-1,\"options\":{\"num_predict\":1}}" \
      || fail "LLM $llm did not load"
    echo "  ok  LLM $llm"
  fi
  # The agent's TTS sends the OpenAI plugin's default voice; speaches requires the field.
  curl -fsS -m 120 -o "$LOGS/warm-up.wav" http://127.0.0.1:8000/v1/audio/speech \
    -H 'content-type: application/json' \
    -d "{\"model\":\"$tts\",\"input\":\"Aquecendo o MoniBot.\",\"voice\":\"alloy\",\"response_format\":\"wav\"}" \
    || fail "TTS $tts did not load"
  echo "  ok  TTS $tts"
  curl -fsS -m 180 -o /dev/null http://127.0.0.1:8000/v1/audio/transcriptions \
    -F "file=@$LOGS/warm-up.wav" -F "model=$stt" -F language=pt \
    || fail "STT $stt did not load"
  echo "  ok  STT $stt"
}

APPS_PID=""
TAIL_PID=""
stop_apps() {
  [ -z "$TAIL_PID" ] || kill "$TAIL_PID" 2>/dev/null || true
  [ -n "$APPS_PID" ] || return 0
  kill -INT -- "-$APPS_PID" 2>/dev/null || true
  wait "$APPS_PID" 2>/dev/null || true
  echo
  echo "Apps stopped. The containers keep running: \`bun run down\` stops them."
}

start_apps() {
  step "Apps (web :3000, API :3001, agent worker)"
  cd "$ROOT"
  # Own process group, so Ctrl+C stops turbo and every app it started. macOS has no `setsid`.
  local detach=(setsid)
  command -v setsid >/dev/null || detach=(perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV or die $!')
  LOG_LEVEL=info APP_COMMIT="$(git -C "$ROOT" describe --always --dirty --exclude='*' 2>/dev/null || true)" \
    "${detach[@]}" bun run dev --env-mode=loose >"$APP_LOG" 2>&1 &
  APPS_PID=$!
  trap stop_apps EXIT
  # Ctrl+C is the normal way to stop: exit cleanly so `bun run` does not report an error.
  trap 'exit 0' INT TERM
  wait_for 90 "API (log: $APP_LOG)" answers "$API/api/health"
  wait_for 90 "agent worker registered with LiveKit" grep -q "registered worker" "$APP_LOG"
  wait_for 120 "web" answers http://127.0.0.1:3000/
}

check_chain() {
  step "End-to-end checks"
  # Through the API, so the embedder loads with the API's options (on the CPU).
  curl -fsS -m 120 -o /dev/null -X POST "$API/api/knowledge/retrieve" \
    -H "x-agent-secret: $(env_value AGENT_SECRET '')" -H 'content-type: application/json' \
    -d '{"query":"aquecimento","topK":1,"minScore":0}' \
    || fail "RAG retrieval failed (embedding model)"
  echo "  ok  RAG retrieval (embedding model loaded)"
}

up() {
  mkdir -p "$LOGS"
  preflight
  start_containers
  warm_models
  start_apps
  check_chain
  echo
  echo "Ready in $SECONDS s: http://localhost:3000"
  echo "Following $APP_LOG; Ctrl+C stops the apps."
  echo
  tail -n 0 -f "$APP_LOG" &
  TAIL_PID=$!
  wait "$APPS_PID"
}

down() {
  # Rootless Podman can report "rootless netns: kill network process: permission denied" after
  # stopping the last container of the network; a second pass then removes what is left.
  compose down >/dev/null 2>&1 || compose down
  echo "Containers removed; their data stays in the volumes."
}

case "${1:-}" in
  up) up ;;
  down) down ;;
  *) echo "Usage: $0 up|down" >&2; exit 2 ;;
esac
