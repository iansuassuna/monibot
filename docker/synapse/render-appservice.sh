#!/bin/sh
# Prints MoniBot's appservice registration, filled from env (secrets never live in the repo).
# start.sh uses it for the local Synapse; for any other homeserver, save the output there and list
# the file in `app_service_config_files`:
#
#   MATRIX_BOT_USER_ID=@monibot:example.org MONIBOT_API_URL=https://monibot.example.org/api/matrix \
#   MATRIX_AS_TOKEN=... MATRIX_WEBHOOK_SECRET=... sh docker/synapse/render-appservice.sh
set -eu
: "${MATRIX_AS_TOKEN:?}" "${MATRIX_WEBHOOK_SECRET:?}" "${MONIBOT_API_URL:?}"
bot="${MATRIX_BOT_USER_ID:-@monibot:localhost}"
case "$bot" in
  @?*:?*) ;;
  *) echo "MATRIX_BOT_USER_ID must look like @monibot:example.org" >&2; exit 1 ;;
esac
localpart="${bot#@}"
localpart="${localpart%%:*}"
# The server name goes into a regex: `.` must not match any character.
server_regex="$(printf '%s' "${bot#*:}" | sed 's/\./\\\\./g')"
sed -e "s|__MATRIX_AS_TOKEN__|${MATRIX_AS_TOKEN}|" \
    -e "s|__MATRIX_HS_TOKEN__|${MATRIX_WEBHOOK_SECRET}|" \
    -e "s|__MONIBOT_API_URL__|${MONIBOT_API_URL}|" \
    -e "s|__BOT_LOCALPART__|${localpart}|" \
    -e "s|__SERVER_NAME_REGEX__|${server_regex}|" \
    "$(dirname "$0")/monibot-appservice.template.yaml"
