# Activar Turnstile en SEFEL

Este proyecto publica la interfaz desde Netlify y guarda las cotizaciones mediante la función `submit-request` de Supabase. Django no se ejecuta en Netlify.

## 1. Cloudflare

En https://dash.cloudflare.com/ abre Turnstile y crea un widget llamado SEFEL cotizaciones. Selecciona Managed e incorpora como hostname `sefel-django-v9.netlify.app`, sin https ni barra. Guarda la Site Key y la Secret Key. No compartas la Secret Key por chat ni la subas a GitHub.

## 2. Netlify

En https://app.netlify.com/projects/sefel-django-v9/configuration/env crea `TURNSTILE_SITE_KEY` con la Site Key pública. Vuelve a desplegar la rama main después de guardarla. `scripts/build_public.sh` generará `turnstile-config.js` usando el valor de la variable, sin modificar el código fuente.

## 3. Supabase

En https://supabase.com/dashboard/project/jxnzolkwexymmtsypnix/functions/secrets revisa y define las variables:

- `TURNSTILE_SECRET`: Secret Key privada de Cloudflare.
- `REQUIRE_TURNSTILE`: `true`.
- `TURNSTILE_ALLOWED_HOSTNAMES`: `sefel-django-v9.netlify.app`.
- `ALLOWED_ORIGINS`: incluir `https://sefel-django-v9.netlify.app` sin barra final; conservar otros orígenes autorizados separados por comas.
- `ACCESS_HASH_SECRET`: longitud mínima 32 caracteres, solo si todavía falta. No reemplazar valores existentes sin necesidad.

No copies `SUPABASE_SECRET_KEY` o la clave `service_role` al frontend. La sitekey es pública, el secreto solo corresponde a Supabase.

## 4. Pruebas

En la web pública abre Solicitar cotización. El botón queda bloqueado hasta recibir un token válido. Completa el widget y envía una solicitud claramente marcada como prueba. Comprueba el folio en Intranet y el registro en Supabase. Un token inválido, expirado, con acción distinta o de otro hostname debe rechazarse.

El formulario continuará bloqueado si falta cualquiera de las claves. No desactives Turnstile para habilitar envíos.

## 5. Publicación

El sitio de Netlify requiere un nuevo despliegue tras configurar TURNSTILE_SITE_KEY. Si más adelante cambias de dominio, agrégalo en Cloudflare y también en TURNSTILE_ALLOWED_HOSTNAMES y ALLOWED_ORIGINS.
