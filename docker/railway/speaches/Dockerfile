# Same pin as docker/docker-compose.yml, with the speech models inside: no volume, no download at start.
FROM ghcr.io/speaches-ai/speaches@sha256:21e3df06d842fb7802ab470dd77c25f0e8c0d22950e8d8c6ae886e851af53ef8
ARG WHISPER_MODEL=Systran/faster-whisper-small
ARG TTS_MODEL=speaches-ai/piper-pt_BR-faber-medium
RUN uvicorn --factory speaches.main:create_app & \
    curl -fsS --retry 60 --retry-delay 1 --retry-connrefused -o /dev/null http://127.0.0.1:8000/health \
    && curl -fsS -X POST "http://127.0.0.1:8000/v1/models/$WHISPER_MODEL" \
    && curl -fsS -X POST "http://127.0.0.1:8000/v1/models/$TTS_MODEL"
# Executable in Git, so COPY keeps the mode.
COPY docker/railway/speaches/start.sh /usr/local/bin/monibot-start
CMD ["monibot-start"]
