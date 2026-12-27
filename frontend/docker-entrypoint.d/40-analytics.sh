#!/bin/sh
# Genera el snippet de Cloudflare Web Analytics a partir de CF_BEACON_TOKEN.
# nginx.app.conf lo incluye; sin token (o con uno inválido) no se inyecta nada.
set -eu

CONF=/tmp/analytics.conf
rm -f "$CONF"

[ -n "${CF_BEACON_TOKEN:-}" ] || exit 0

if ! printf '%s' "$CF_BEACON_TOKEN" | grep -Eqx '[0-9a-f]{32}'; then
  echo "40-analytics: CF_BEACON_TOKEN inválido (se esperan 32 caracteres hex); analytics deshabilitado." >&2
  exit 0
fi

cat > "$CONF" <<CONF
sub_filter '</body>' '<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token": "$CF_BEACON_TOKEN"}\'></script></body>';
CONF
echo "40-analytics: Cloudflare Web Analytics habilitado."
