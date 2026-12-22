#!/bin/sh
# Starts Ollama and loads the embedding model right away: loading takes longer than the agent waits
# for a retrieval, so the first question after a deploy would be discarded. OLLAMA_KEEP_ALIVE keeps
# it loaded. A failed warm-up only logs.
set -u

warm_up() {
  for _ in $(seq 60); do
    ollama list >/dev/null 2>&1 && break
    sleep 1
  done
  ollama run "$OLLAMA_EMBED_MODEL" 'Aquecendo o MoniBot.' >/dev/null
}

(if warm_up; then echo 'warm-up done'; else echo 'warm-up failed' >&2; fi) &
exec ollama serve
