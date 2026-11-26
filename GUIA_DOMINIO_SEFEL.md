# SEFEL Django v9 — Guía de dominio y publicación web

**Repositorio:** https://github.com/bryan-PB/SEFEL_Django_v9  
**Proyecto de Supabase:** `sefel-web` (`jxnzolkwexymmtsypnix`).  
**Fecha de la guía:** 26 de noviembre de 2026.

## 1. ¿Qué es un dominio y qué es el hosting?

- **Dominio / dirección web:** lo que escribe el visitante. Por ejemplo, `www.tudominio.cl`.
- **Hosting / alojamiento:** el servidor donde están y se ejecutan los archivos del sitio.
- **DNS:** el sistema que conecta el dominio con el servidor correcto.
- **HTTPS:** cifra la conexión entre el visitante y la página.

**La dirección gratuita que corresponde a este repositorio, una vez publicada la web, es:**

`https://bryan-pb.github.io/SEFEL_Django_v9/`

No hace falta comprar un dominio para usar esta dirección de GitHub Pages; se habilita al publicar. **No afirmar que está activa hasta que GitHub Actions muestre un despliegue correcto y la URL abra.**

## 2. Diferencia esencial: interfaz web versus Django

Este proyecto mezcla:

1. `frontend_estatico/`: HTML, CSS, JavaScript y conexión del navegador con **Supabase**. **Puede alojarse en GitHub Pages.**
2. `sefel/`, `manage.py`, `contacto/`, `cotizaciones/`, etc.: **servidor Django (Python)** y API. **No puede ejecutarse en GitHub Pages**, porque Pages solo aloja sitios estáticos.

**Solución preparada:** `.github/workflows/publicar-pages.yml` empaqueta exclusivamente `frontend_estatico/` y no expone el código Django a través de GitHub Pages. Permite mostrar el diseño y la intranet que usa Supabase desde el navegador. No implementa por sí solo las vistas `/contacto/`, `/api/cotizaciones/` ni el envío SMTP de Django.

> El flujo antiguo de Pages falló por intentar procesar toda la raíz del proyecto con Jekyll. En el registro se ve el error `Liquid syntax error: Unknown tag 'csrf_token'` del README. El nuevo workflow publica únicamente HTML, CSS, JS y recursos públicos, sin Jekyll.

## 3. Activar la dirección gratuita — pasos exactos

1. Abre **https://github.com/bryan-PB/SEFEL_Django_v9/settings/pages**.
2. En **Build and deployment → Source**, cambia **Deploy from a branch** por **GitHub Actions**. En la captura que enviaste estaba configurado `main / (root)`; esa configuración *no* es adecuada para este proyecto Django.
3. Guarda el cambio si GitHub muestra un botón para hacerlo.
4. Abre **https://github.com/bryan-PB/SEFEL_Django_v9/actions**.
5. Busca el workflow **Publicar SEFEL (sitio estático)**. En **Run workflow**, elige `main` y ejecuta; también se activará con futuras modificaciones de `frontend_estatico/`.
6. Abre la ejecución y comprueba que termine en **verde / Success**.
7. Vuelve a **Settings → Pages**: GitHub indicará la URL de la web publicada. Ábrela y verifica logo, servicios, Sobre nosotros e intranet.

**URL esperada:** https://bryan-pb.github.io/SEFEL_Django_v9/

Si aparece **404**, comprueba que el workflow haya terminado bien y que Source sea GitHub Actions; la publicación puede tardar unos minutos. Si aparece un error de permisos o de `pages deployment`, revisa **Settings → Actions → General** y las opciones de Pages del repositorio.

## 4. ¿La página ya guarda cotizaciones y envía correos?

No necesariamente. La interfaz está en `mode: 'live'` y contiene **solo** la URL y una *publishable key* de Supabase, adecuadas para navegador. Pero:

- El **login de Supabase Auth** se puede usar desde la interfaz si el proyecto y los permisos siguen correctos.
- Las cotizaciones públicas se bloquean hasta que la Edge Function `submit-request` tenga su CAPTCHA (Cloudflare Turnstile), secretos privados y `ALLOWED_ORIGINS` correctamente configurados. No desactives esos controles al publicar.
- **Gmail/SMTP** requiere configurar credenciales **privadas en el servidor**, no en `config.js` ni en archivos públicos de GitHub.
- Para la función `project-access`, también debe estar autorizada la dirección del sitio en `ALLOWED_ORIGINS` de Supabase.
- En Supabase Auth, revisa **Authentication → URL Configuration** para habilitar los *redirect URLs* necesarios cuando uses enlaces de recuperación o confirmación. No cambies la configuración a ciegas; agrega la URL nueva según los flujos de la aplicación.

**Origen público (sin barra final para CORS, salvo que la implementación lo exija):** `https://bryan-pb.github.io`. La ruta de proyecto es `/SEFEL_Django_v9/`; las cabeceras `Origin` del navegador incluyen solamente el esquema y el host.

No debes subir `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `DJANGO_SECRET_KEY`, contraseña de base de datos, claves SMTP/Gmail ni tokens OAuth a GitHub.

## 5. Opcional: usar un dominio propio `.cl`

**Este paso requiere que seas titular del dominio** y tengas acceso a su configuración DNS. Esta guía utiliza `www.tudominio.cl` como **ejemplo**, no significa que esté comprado ni disponible.

1. Busca y compra un dominio disponible con un registrador acreditado (para `.cl`, consulta **https://www.nic.cl/**). El registro tiene un costo y renovación conforme al proveedor.
2. En GitHub abre **Settings → Pages → Custom domain**, escribe `www.tudominio.cl` y guarda.
3. En el panel DNS del registrador crea un registro:

   | Tipo | Host/Nombre | Destino / Valor |
   |---|---|---|
   | `CNAME` | `www` | `bryan-pb.github.io` |

   **Importante:** no escribas `https://` ni `/SEFEL_Django_v9/` en el destino DNS.
4. Espera a que el DNS se propague y vuelve a GitHub Pages para comprobar que el dominio está reconocido.
5. Activa **Enforce HTTPS** cuando la opción esté disponible.
6. Para usar también la raíz `tudominio.cl`, consulta la configuración de `A`/`ALIAS`/`ANAME` en la documentación oficial de GitHub y configura la redirección a `www` sin alterar otros servicios del dominio.
7. En Supabase actualiza `ALLOWED_ORIGINS` y los redirect URLs para la dirección nueva (`https://www.tudominio.cl`).

**Si en el futuro deseas que el dominio ejecute las vistas y APIs de Django**, tendrás que apuntar el DNS a un alojamiento de aplicaciones Python (por ejemplo Render, Railway, PythonAnywhere o un VPS), configurar `ALLOWED_HOSTS`, CSRF, HTTPS, archivos estáticos y una base persistente para los modelos de Django. No basta con colocar la carpeta Django en GitHub Pages.

## 6. ¿Qué debe probar el profesor?

- **Prueba de interfaz**: home, identidad corporativa, servicios, portafolio y navegación desde la URL de GitHub Pages.
- **Prueba de Supabase**: acceso administrativo, lectura de cotizaciones existentes; solo después de comprobar permisos y configuración de producción.
- **Prueba real de Django**: ejecutar `python manage.py runserver` localmente (o desplegar Django en hosting Python), comprobar formularios, CSRF, `APIView`, serializers y correos desde un entorno configurado.

GitHub Pages no prueba por sí mismo que Django esté en ejecución.

## 7. Enlaces de ayuda oficiales

- Publicación con GitHub Actions: https://docs.github.com/es/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- Crear GitHub Pages y limitaciones de Python: https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
- Dominio personalizado y registros DNS: https://docs.github.com/es/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site

## 8. Estado de entrega

- Workflow de publicación estática: **preparado para GitHub**.
- Dirección gratuita: **prevista**, no afirmarla como activa hasta comprobar el despliegue.
- Dominio `.cl` personalizado: **no adquirido ni configurado** (necesita elección y acceso al registrador).
- Django en servidor público: **pendiente** de hosting Python.