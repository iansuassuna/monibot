# Built from the repository root. Same pins as docker/docker-compose.yml.
FROM docker.io/library/caddy:2.11.9 AS caddy

FROM docker.io/matrixdotorg/synapse@sha256:97665cd4539dcf107c69fb6afdb720e1d1c9c09fb2b5701fb13d6c33b22cd8f0
COPY --from=caddy /usr/bin/caddy /usr/local/bin/caddy
COPY docker/synapse/log.config /config/
COPY docker/synapse/render-appservice.sh docker/synapse/monibot-appservice.template.yaml /config/
COPY docker/synapse/render-lk-jwt-appservice.sh docker/synapse/lk-jwt-appservice.template.yaml /config/
COPY docker/external/synapse-homeserver.template.yaml docker/railway/synapse/Caddyfile docker/railway/synapse/start.sh /config/
EXPOSE 8008
ENTRYPOINT ["/bin/bash", "/config/start.sh"]
