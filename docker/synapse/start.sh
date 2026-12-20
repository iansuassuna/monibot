#!/bin/sh
# Renders the appservice registration, generates the missing secrets, then starts Synapse.
set -eu
mkdir -p /data/media_store
sh /config/render-appservice.sh > /data/monibot-appservice.yaml
{ [ -f /data/localhost.signing.key ] && [ -f /data/registration_shared_secret ]; } || python -m synapse.app.homeserver --config-path /config/homeserver.yaml --generate-keys
exec python -m synapse.app.homeserver --config-path /config/homeserver.yaml
