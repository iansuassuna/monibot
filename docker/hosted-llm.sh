# Sourced by monibot.sh and external/external.sh, which define `fail`.
# The hosted LLM (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL) replaces Ollama's for new sessions.

# Prints one setting from .env, empty when it is not set.
llm_setting() { grep -E "^$1=" "$ROOT/.env" | tail -1 | cut -d= -f2- || true; }

# True when any of the three is set, so that an incomplete setup is reported instead of ignored.
uses_hosted_llm() { [ -n "$(llm_setting LLM_BASE_URL)$(llm_setting LLM_API_KEY)$(llm_setting LLM_MODEL)" ]; }

# LOCAL_LLM=off: the pipelines use other services, so Ollama only searches the material.
uses_local_llm() { ! uses_hosted_llm && [ "$(llm_setting LOCAL_LLM)" != off ]; }

# One-token question: proves the address, the key, its credit and the model name.
check_hosted_llm() {
  local url key model effort status
  url="$(llm_setting LLM_BASE_URL)"; key="$(llm_setting LLM_API_KEY)"; model="$(llm_setting LLM_MODEL)"
  effort="$(llm_setting LLM_REASONING_EFFORT)"
  [ -n "$url" ] && [ -n "$key" ] && [ -n "$model" ] \
    || fail "set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL together in .env, or none of them"
  # The key goes through stdin: command arguments are visible to other users.
  status="$(printf 'header = "Authorization: Bearer %s"\n' "$key" \
    | curl -sS -m 60 -K - -o /dev/null -w '%{http_code}' "${url%/}/chat/completions" \
      -H 'content-type: application/json' \
      -d "{\"model\":\"$model\",\"max_tokens\":1,${effort:+\"reasoning_effort\":\"$effort\",}\"messages\":[{\"role\":\"user\",\"content\":\"ok\"}]}")" \
    || fail "cannot reach the hosted LLM at $url"
  case "$status" in
    200) echo "  ok  hosted LLM $model" ;;
    401) fail "the hosted LLM refused the key (401): check LLM_API_KEY" ;;
    402) fail "the hosted LLM has no credit left for this key (402)" ;;
    429) fail "the hosted LLM is over its request limit (429): free models have a daily one" ;;
    *) fail "the hosted LLM answered $status: check LLM_BASE_URL and LLM_MODEL ($model)" ;;
  esac
}

# Ollama keeps the local LLM loaded forever (about 5 GB): frees it when it is not going to be used.
unload_local_llm() {
  local model
  model="$(llm_setting OLLAMA_LLM_MODEL)"
  curl -fsS -m 30 -o /dev/null "$1/api/generate" \
    -d "{\"model\":\"${model:-llama3.1:8b}\",\"keep_alive\":0}" 2>/dev/null || true
}
