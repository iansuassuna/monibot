# Sourced by monibot.sh and external/external.sh: whether Ollama's LLM is used, and what replaced
# the one that used to be in .env.

# Prints one setting from .env, empty when it is not set.
llm_setting() { grep -E "^$1=" "$ROOT/.env" | tail -1 | cut -d= -f2- || true; }

# LOCAL_LLM=off: the pipelines use other services, so Ollama only searches the material.
uses_local_llm() { [ "$(llm_setting LOCAL_LLM)" != off ]; }

# Until 2026-12-29 these held the LLM and its key. Names the ones left, never their values.
warn_ignored_llm_settings() {
  local name found=""
  for name in LLM_BASE_URL LLM_API_KEY LLM_MODEL LLM_REASONING_EFFORT; do
    [ -z "$(llm_setting "$name")" ] || found="$found $name"
  done
  [ -n "$found" ] || return 0
  echo "  !!  ignored in .env:$found. Add the service in Conexões, make its pipeline the default,"
  echo "      remove these lines and set LOCAL_LLM=off, or Ollama's LLM (about 5 GB) is loaded"
}

# Ollama keeps the local LLM loaded forever (about 5 GB): frees it when it is not going to be used.
unload_local_llm() {
  local model
  model="$(llm_setting OLLAMA_LLM_MODEL)"
  curl -fsS -m 30 -o /dev/null "$1/api/generate" \
    -d "{\"model\":\"${model:-llama3.1:8b}\",\"keep_alive\":0}" 2>/dev/null || true
}
