# SEFEL en GitHub Pages — migración sin Netlify

## Dirección
`https://bryan-pb.github.io/SEFEL_Django_v9/`

## Lo que ya está automatizado
El workflow `.github/workflows/publicar-pages.yml` publica `frontend_estatico/` en cada cambio a `main`. Conserva la misma base de datos de Supabase; no crea ni copia usuarios ni solicitudes. El frontend utiliza rutas relativas (`./`) para funcionar dentro de `/SEFEL_Django_v9/`. GitHub Pages es estático: no ejecuta Django, pero SEFEL en producción ya consume Supabase Auth, Storage y Edge Functions.

Para evitar errores CORS, las funciones de Supabase aceptan el origen exacto `https://bryan-pb.github.io`, además de los orígenes configurados en `ALLOWED_ORIGINS`. El backend valida JWT para operaciones administrativas y Turnstile para envíos públicos.

## Configuración que debe confirmar el propietario (sin compartir secretos)

1. **Supabase Auth**: `https://supabase.com/dashboard/project/jxnzolkwexymmtsypnix/auth/url-configuration`. Añadir a **Redirect URLs**: `https://bryan-pb.github.io/SEFEL_Django_v9/`. Mantener las URLs de Netlify. No cambiar Site URL todavía: conservar Netlify como respaldo hasta la validación completa. La app usa `location.origin + location.pathname` para recuperación.
2. **Cloudflare Turnstile**: en el widget de SEFEL, añadir el nombre de host `bryan-pb.github.io` a los hostnames autorizados, conservando `sefel-django-v9.netlify.app`. El Site Key es público y está en `turnstile-config.js`; **no** copiar aquí el Secret Key. La Edge Function valida hostname y token.
3. **Navegadores**: al cambiar de origen, las sesiones de Netlify no se comparten con GitHub Pages. Iniciar sesión nuevamente con las contraseñas que ya funcionan (Brave administrador y Edge operador).
4. **Prueba del formulario sin crear datos**: comprobar que se muestra el widget y se habilita el botón solo después de validarlo. No enviar solicitudes de producción de prueba hasta confirmar configuración con el propietario. Para prueba de escritura posterior, acordar un caso nuevo que no afecte `SEF-000003` ni `SEF-000004`.
5. **Prueba de seguridad**: sin cambiar datos, comprobar que operador solo ve Solicitudes, puede ver adjuntos de solicitudes y el administrador conserva sus pestañas.
6. **GitHub Pages**: verificar en GitHub Settings → Pages la URL del sitio. La ejecución del workflow es evidencia de construcción/publicación; abrir URL para comprobar disponibilidad desde navegador.

## Recuperación de rutas inexistentes (404)

GitHub Pages es un servicio de archivos estáticos, no un servidor que reescriba automáticamente cualquier URL al `index.html`. Por ejemplo, añadir `/a` después de `/SEFEL_Django_v9/` normalmente muestra un 404 del proveedor.

SEFEL incluye `frontend_estatico/404.html` y `404-redirect.js` para que, al visitar una dirección que no existe:

- Un error como `https://bryan-pb.github.io/SEFEL_Django_v9/a` redirija al **inicio real**.
- Las rutas comprensibles `/servicios`, `/portafolio`, `/intranet`, `/registro`, `/solicitar-cotizacion` se conviertan a las vistas internas ya existentes, por ejemplo `/#servicios` y `/#admin`.
- Si el enlace es de Supabase Auth y contiene `#access_token=...` o `?code=...`, se preserve el fragmento o código de autenticación **solo dentro del mismo origen**. No se transmiten tokens a dominios externos.
- La página de error tenga logo, botones de inicio/cotización/acceso y enlaces funcionales sin JavaScript (con regreso automático después de 5 segundos).
- Si faltara también la página principal por un fallo de publicación, se evite una redirección en bucle y aparezca una indicación de recuperación manual.

**Límite técnico:** la respuesta inicial de GitHub Pages para la dirección inexistente continúa siendo HTTP **404**, porque el alojamiento no admite reglas de reescritura del servidor. La solución recupera la navegación del usuario automáticamente mediante una redirección de navegador a una URL válida; no convierte un recurso inexistente en HTTP 200. Para ese tipo de reescritura haría falta un proveedor con reglas de rutas, que no es necesario para el caso actual.

**Comprobación:** abrir `https://bryan-pb.github.io/SEFEL_Django_v9/a` en una pestaña nueva. La URL final debe quedar en `https://bryan-pb.github.io/SEFEL_Django_v9/`. Abrir además `https://bryan-pb.github.io/SEFEL_Django_v9/servicios` para comprobar que abre la sección de servicios. No debe enviarse ninguna cotización de prueba.

## Regreso a Netlify
`https://sefel-django-v9.netlify.app/#admin` sigue operativo como respaldo. No eliminar proyecto ni desactivar Supabase. Las nuevas publicaciones de Netlify están suspendidas por los créditos Free, no afecta a GitHub Pages.

## Seguridad
- Nunca subir `TURNSTILE_SECRET`, claves `service_role`, contraseñas SMTP o tokens OAuth.
- El dominio `bryan-pb.github.io` de GitHub Pages comparte origen con otros proyectos publicados en el mismo usuario GitHub. Evitar publicar scripts de terceros no confiables bajo ese origen.
- La protección de Auth está en Supabase, no en el proveedor de alojamiento estático.
