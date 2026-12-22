#!/bin/bash
# Renders the external test homeserver's template for Railway's domains, then runs Synapse behind Caddy.
set -euo pipefail
# Empty until the services have public domains. Synapse must not start without them: the server name
# is part of every account and can never change.
: "${MATRIX_SERVER_NAME:?generate the synapse domain first}" "${RTC_DOMAIN:?generate the lk-jwt-service domain first}"

mkdir -p /data/media_store
MATRIX_BOT_USER_ID="@monibot:$MATRIX_SERVER_NAME" sh /config/render-appservice.sh > /config/monibot-appservice.yaml
sh /config/render-lk-jwt-appservice.sh > /config/lk-jwt-appservice.yaml
sed -e "s|matrix\.__DOMAIN__|$MATRIX_SERVER_NAME|g" -e "s|rtc\.__DOMAIN__|$RTC_DOMAIN|g" \
  -e "s|__LIVEKIT_URL__|${LIVEKIT_URL:?}|" \
  /config/synapse-homeserver.template.yaml > /config/homeserver.yaml
{ [ -f /data/signing.key ] && [ -f /data/registration_shared_secret ]; } \
  || python -m synapse.app.homeserver -c /config/homeserver.yaml --generate-keys

python -m synapse.app.homeserver -c /config/homeserver.yaml &
caddy run --config /config/Caddyfile --adapter caddyfile &
trap 'kill $(jobs -p) 2>/dev/null; wait; exit 0' TERM INT
# Either one stopping ends the container, so that Railway restarts both.
wait -n || true
kill $(jobs -p) 2>/dev/null || true
exit 1
