#!/usr/bin/env bash
# Copia solo los archivos de la página pública para publicarlos en Netlify.
set -euo pipefail
cd "$(dirname "$0")/.."

source_dir="frontend_estatico"
output_dir="_public_dist"
for file in index.html styles.css app.js config.js assets/logo-sefel.png assets/favicon.png; do
  if [[ ! -s "$source_dir/$file" ]]; then
    echo "Falta un archivo necesario: $source_dir/$file" >&2
    exit 1
  fi
done

rm -rf "$output_dir"
mkdir -p "$output_dir"
cp -a "$source_dir/." "$output_dir/"
cat > "$output_dir/_headers" <<'HDR'
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: geolocation=(), microphone=(), camera=()
  Content-Security-Policy: default-src 'self'; script-src 'self' https://cdn.jsdelivr.net https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com; img-src 'self' data: https://*.supabase.co; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
HDR
printf 'Sitio preparado en %s/%s\n' "$PWD" "$output_dir"
