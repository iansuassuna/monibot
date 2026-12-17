#!/bin/sh
# Renders the appservice registration, generates the signing key on first boot, then starts Synapse.
set -eu
mkdir -p /data/media_store
sh /config/render-appservice.sh > /data/monibot-appservice.yaml
[ -f /data/localhost.signing.key ] || python -m synapse.app.homeserver --config-path /config/homeserver.yaml --generate-keys
exec python -m synapse.app.homeserver --config-path /config/homeserver.yaml
