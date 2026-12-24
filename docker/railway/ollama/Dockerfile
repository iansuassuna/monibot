# Same pin as docker/docker-compose.yml, with the embedding model inside: no volume, no download at
# start. The LLM is hosted.
FROM docker.io/ollama/ollama@sha256:1cabd20e1762a7a8444bf4a7110b346d923cd77ab6c97c984434140638c913ec
ARG OLLAMA_EMBED_MODEL=nomic-embed-text-v2-moe
RUN set -e; ollama serve & \
    for _ in $(seq 60); do ollama list >/dev/null 2>&1 && break; sleep 1; done; \
    ollama pull "$OLLAMA_EMBED_MODEL"
# Executable in Git, so COPY keeps the mode.
COPY docker/railway/ollama/start.sh /usr/local/bin/monibot-start
ENTRYPOINT ["monibot-start"]
