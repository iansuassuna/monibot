#!/bin/sh
# Run by the nginx image before it starts: writes the addresses that browsers use.
set -eu
: "${MATRIX_SERVER_NAME:?generate the synapse domain first}"
cat > /app/config.json <<JSON
{
  "default_server_config": {
    "m.homeserver": { "base_url": "https://$MATRIX_SERVER_NAME", "server_name": "$MATRIX_SERVER_NAME" }
  },
  "matrix_rtc_mode": "compatibility"
}
JSON
