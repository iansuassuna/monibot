# Built from the repository root. Same pin as docker/docker-compose.yml.
FROM ghcr.io/element-hq/element-call:v0.30.2
USER root
COPY docker/railway/element-call/40-render-config.sh /docker-entrypoint.d/
RUN chmod 755 /docker-entrypoint.d/40-render-config.sh && touch /app/config.json && chown 101:101 /app/config.json
USER 101
