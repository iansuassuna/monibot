#!/bin/sh
# Prints lk-jwt-service's appservice registration, filled from env, like render-appservice.sh does
# for MoniBot's. Both go in `app_service_config_files`:
#
#   MATRIX_SERVER_NAME=example.org LK_JWT_URL=http://127.0.0.1:8080 \
#   LIVEKIT_AS_TOKEN=... LIVEKIT_HS_TOKEN=... sh docker/synapse/render-lk-jwt-appservice.sh
set -eu
: "${LIVEKIT_AS_TOKEN:?}" "${LIVEKIT_HS_TOKEN:?}" "${LK_JWT_URL:?}" "${MATRIX_SERVER_NAME:?}"
# The server name goes into a regex: `.` must not match any character.
server_regex="$(printf '%s' "$MATRIX_SERVER_NAME" | sed 's/\./\\\\./g')"
sed -e "s|__LIVEKIT_AS_TOKEN__|${LIVEKIT_AS_TOKEN}|" \
    -e "s|__LIVEKIT_HS_TOKEN__|${LIVEKIT_HS_TOKEN}|" \
    -e "s|__LK_JWT_URL__|${LK_JWT_URL}|" \
    -e "s|__SERVER_NAME_REGEX__|${server_regex}|" \
    "$(dirname "$0")/lk-jwt-appservice.template.yaml"
