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
# Las vistas de PR usan datos locales: jamás apuntan a Auth/Storage productivo.
if [[ "${CONTEXT:-}" == "deploy-preview" || "${CONTEXT:-}" == "branch-deploy" ]]; then
  node - <<'PREVIEW'
const fs = require('node:fs');
const safeConfig = {
  mode: 'demo',
  supabaseUrl: '',
  publishableKey: '',
  turnstileSiteKey: '',
  quoteEmailVerification: false,
  quoteReceiptRecovery: false,
  allowQuoteDocx: false
};
fs.writeFileSync('_public_dist/config.js',
  '/* SEFEL preview sin conexión a datos reales. */\n'
  + 'window.SEFEL_CONFIG = ' + JSON.stringify(safeConfig, null, 2) + ';\n');
PREVIEW
  echo 'Vista previa aislada: datos simulados, sin conexión a Supabase.'
fi
# La sitekey es pública; Netlify la incorpora al archivo que se publica.
node - <<'NODE'
const fs = require('node:fs');
const key = (process.env.TURNSTILE_SITE_KEY || '').trim();
if (key && !/^[A-Za-z0-9_-]{10,200}$/.test(key)) {
  console.error('TURNSTILE_SITE_KEY no tiene el formato esperado.');
  process.exit(1);
}
fs.writeFileSync('_public_dist/turnstile-config.js',
  'window.SEFEL_CONFIG.turnstileSiteKey = ' + JSON.stringify(key) + ';\n');
  
// El mismo origen sirve para GitHub Pages en /SEFEL_Django_v9/ y Netlify en /.
// Solo transformar la copia de distribución: no modificar los archivos
// originales que utiliza GitHub Pages.
const pagesPrefix='/SEFEL_Django_v9/';
for(const filename of ['404.html','404-redirect.js']){
  const output='_public_dist/'+filename;
  const source=fs.readFileSync(output,'utf8');
  if(!source.includes(pagesPrefix))throw new Error('Falta prefijo de Pages en '+filename);
  fs.writeFileSync(output,source.split(pagesPrefix).join('/'));
}

NODE
cat > "$output_dir/_headers" <<'HDR'
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: geolocation=(), microphone=(), camera=()
  Content-Security-Policy: default-src 'self'; script-src 'self' https://cdn.jsdelivr.net https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com; img-src 'self' data: https://*.supabase.co; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
HDR
printf 'Sitio preparado en %s/%s\n' "$PWD" "$output_dir"
