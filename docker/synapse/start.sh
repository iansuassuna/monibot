#!/bin/sh
# Renders the configuration and the appservice registrations, generates the missing secrets, then starts Synapse.
set -eu
mkdir -p /data/media_store
sed "s|__LIVEKIT_URL__|${LIVEKIT_URL:?}|" /config/homeserver.yaml > /data/homeserver.yaml
sh /config/render-appservice.sh > /data/monibot-appservice.yaml
sh /config/render-lk-jwt-appservice.sh > /data/lk-jwt-appservice.yaml
{ [ -f /data/localhost.signing.key ] && [ -f /data/registration_shared_secret ]; } || python -m synapse.app.homeserver --config-path /data/homeserver.yaml --generate-keys
exec python -m synapse.app.homeserver --config-path /data/homeserver.yaml
