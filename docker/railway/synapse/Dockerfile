# Built from the repository root. Same pins as docker/docker-compose.yml.
FROM docker.io/library/caddy:2.11.9 AS caddy

FROM docker.io/matrixdotorg/synapse:v1.167.1@sha256:7349ce7195d8154b9aa1ba683cbae695d94b8eae172819bd3b372b94f2eb0550
COPY --from=caddy /usr/bin/caddy /usr/local/bin/caddy
COPY docker/synapse/log.config /config/
COPY docker/synapse/render-appservice.sh docker/synapse/monibot-appservice.template.yaml /config/
COPY docker/synapse/render-lk-jwt-appservice.sh docker/synapse/lk-jwt-appservice.template.yaml /config/
COPY docker/external/synapse-homeserver.template.yaml docker/railway/synapse/Caddyfile docker/railway/synapse/start.sh /config/
EXPOSE 8008
ENTRYPOINT ["/bin/bash", "/config/start.sh"]
