# Caddy with the Cloudflare DNS module: certificates are validated through DNS, as Let's Encrypt
# cannot reach a server that is only on the VPN.
FROM docker.io/library/caddy:2.11.9-builder AS builder
RUN xcaddy build v2.11.9 --with github.com/caddy-dns/cloudflare@v0.2.4

FROM docker.io/library/caddy:2.11.9
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
