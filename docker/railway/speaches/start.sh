#!/bin/sh
# Starts speaches and loads the agent's speech models right away, as `bun run up` does locally:
# otherwise the first turn of every session pays the load. The models are the agent's own
# (WHISPER_MODEL, TTS_MODEL), so speaches keeps a single copy of each. A failed warm-up only logs.
set -u
url="http://127.0.0.1:${UVICORN_PORT:-8000}"

warm_up() {
  curl -fsS --retry 120 --retry-delay 1 --retry-connrefused -o /dev/null "$url/health" &&
    curl -fsS -m 120 -o /tmp/warm-up.wav "$url/v1/audio/speech" -H 'content-type: application/json' \
      -d "{\"model\":\"$TTS_MODEL\",\"input\":\"Aquecendo o MoniBot.\",\"voice\":\"alloy\",\"response_format\":\"wav\"}" &&
    curl -fsS -m 180 -o /dev/null "$url/v1/audio/transcriptions" \
      -F file=@/tmp/warm-up.wav -F "model=$WHISPER_MODEL" -F language=pt
}

(if warm_up; then echo 'warm-up done'; else echo 'warm-up failed' >&2; fi) &
exec uvicorn --factory speaches.main:create_app
