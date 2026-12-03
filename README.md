# SEFEL Ingeniería & Construcción — plataforma web e intranet

> **Documentación actualizada al 3 de diciembre de 2026.** Este repositorio comenzó como la adaptación académica v9 con Django, pero la interfaz publicada y las funciones de Supabase evolucionaron posteriormente. El historial completo distingue cada commit de los cambios desplegados y conserva intacta la documentación original.

## Estado actual del proyecto

- **Página pública e intranet:** [SEFEL en GitHub Pages](https://bryan-pb.github.io/SEFEL_Django_v9/), publicada a partir de `frontend_estatico/`. GitHub Pages no ejecuta el servidor Python/Django.
- **Datos y autenticación:** Supabase PostgreSQL, Auth, Storage y Edge Functions. Se conservan los perfiles de **administrador** y **operador** con permisos diferentes.
- **Funciones:** solicitudes de cotización con validaciones y Turnstile; gestión de solicitudes y estados; portafolio y carpeta virtual de proyectos; servicios, usuarios y avisos por correo.
- **Acceso del personal:** botón «Iniciar sesión» separado del menú, saludo con nombre tras autenticarse, recuperación de contraseña y cambio voluntario de clave.
- **Interfaz:** modo claro/oscuro y confirmaciones corporativas; fechas de emisión automáticas e inmutables, con vencimiento editable según permisos.
- **Correo:** confirmaciones y alertas de solicitudes con plantillas corporativas, envío programado mediante Supabase. **Los correos de recuperación de Supabase Auth son plantillas distintas** y se gestionan en el panel de Auth.
- **Django:** conservado como implementación y conjunto de pruebas locales/servidor, sin sustituir el frontend estático publicado ni crear otra base de solicitudes.

### Historia de las actualizaciones y documentación

- **[Historial completo de los 25 commits](docs/HISTORIAL_ACTUALIZACIONES.md):** cronología, mejoras, seguridad, enlaces a commits y Pull Requests.
- [Publicación de GitHub Pages](docs/GITHUB_PAGES_SEFEL.md).
- [Operación y reintentos de correos](docs/AUTOMATIZACION_CORREOS_SEFEL.md).
- [Seguridad y privilegios de operadores](security/SEFEL_OPERATOR_SECURITY.md).
- [Cambios de validaciones de SEFEL 10.1](CAMBIOS_10_1.md).
- [Trazabilidad académica Django](TRAZABILIDAD_CLASES.md).

**Para futuras modificaciones:** usar la [plantilla de Pull Request](.github/pull_request_template.md) y registrar en el historial el commit integrado. Nunca guardar claves privadas ni contraseñas en GitHub.

---

## Antecedentes de la adaptación inicial v9

Esta es una **adaptación real de SEFEL v8** a la estructura Django trabajada en los tres proyectos entregados en clases. Conservo la web con su logo, colores corporativos, sección Sobre nosotros, cotizaciones, panel administrativo y carpeta virtual, y agrego un proyecto Django que puede servir la web, validar cotizaciones, administrar contenido informativo y ofrecer una API con Django REST Framework. **No se ha creado una segunda base de clientes/cotizaciones**.

> Al revisar `SEFEL_Conectado_Supabase_v8.zip`, su contenido todavía tenía nombres y comentarios de v7. Esta entrega consolida el contenido recibido y se identifica como **v9**.

## De dónde sale cada parte

| Material de clases | Concepto identificado | Implementación en SEFEL |
|---|---|---|
| `GAIA_Evaluacion3` | `manage.py`, paquete de configuración, apps por sección, `urls.py` | `manage.py`, `sefel/`, apps `core`, `nosotros`, `servicios`, `contacto`, `cotizaciones`, `proyectos`, `informacion` y `correo` |
| `GAIA_Evaluacion3` | Vistas con `render()` y plantillas de Django | `core/views.py`, `core/templates/core/index.html`, `core/base.html` |
| `GAIA_Evaluacion3` | `forms.Form`, campos, `clean_*`, validaciones y CSRF | `contacto/forms.py`, `contacto/views.py`, `/contacto/` |
| `GAIA_Evaluacion3` | `models.Model`, relaciones ForeignKey, `admin.py`, `migrations` | `informacion/models.py`, `admin.py`, `0001_initial.py`; modelos espejo Supabase `cotizaciones/models.py` y `proyectos/models.py` (ForeignKey y ManyToMany through) |
| `GAIA_Evaluacion3` | `context_processors`, `Paginator`, enlaces editables | `informacion/context_processors.py`, `views.py`, `/informacion/` |
| `OrderService` | DRF: `APIView`, `Response`, `status`, serializers, `IsAuthenticated`, GET/POST | `cotizaciones/views.py`, `serializers.py`, `auth.py`, rutas `/api/cotizaciones/` |
| `mailtest` | `django.core.mail.send_mail`, `EMAIL_HOST`, `EMAIL_PORT`, backend SMTP | `correo/views.py`, `sefel/settings.py`, `/correo/prueba/` |

Las secciones "plantas", "GAIA" y su base de datos **no** fueron copiadas: se trasladaron los patrones técnicos al dominio de construcción de SEFEL.

## Instalación local con Django

1. Instalar **Python 3.11–3.13**. Abrir una terminal dentro de `SEFEL_Django_v9`.
2. Crear entorno e instalar:

   ```bash
   python -m venv .venv
   # Windows:
   .venv\Scripts\activate
   # macOS / Linux:
   # source .venv/bin/activate
   python -m pip install -r requirements.txt
   ```

3. Opcional: crear variables de entorno a partir de `.env.example`. Django **no carga `.env` automáticamente**; utiliza variables del sistema, por ejemplo PowerShell:

   ```powershell
   $env:DJANGO_DEBUG="1"
   $env:DJANGO_SECRET_KEY="clave-larga-para-tu-entorno-local"
   ```

4. Crear tablas **solo de Django** (Auth Django, sesiones, información editable). Esto no modifica las tablas de cotización de Supabase:

   ```bash
   python manage.py migrate
   python manage.py check
   python manage.py test
   python manage.py runserver 8000
   ```

5. Abrir **http://127.0.0.1:8000/**. La ruta `/intranet/` abre la intranet Supabase, donde puedes usar **el mismo usuario administrador de Supabase que ya configuraste**; no te pedirá crear otro usuario Django. Rutas de prueba:

   - `/` inicio corporativo.
   - `/nosotros/`, `/servicios/`, `/portafolio/`, `/carpeta-virtual/`, `/intranet/` se sirven por vistas Django y muestran las secciones originales.
   - `/contacto/` muestra el formulario **Django Forms** con validación de servidor.
   - `/informacion/` muestra recursos editables, con paginación.
   - `/django-admin/` es **el admin nativo Django**, exclusivo de contenido informativo: tiene cuentas Django propias y **no reemplaza la intranet Supabase**.

## Qué se almacena dónde

- **Supabase PostgreSQL** sigue siendo la única fuente de verdad para `solicitud`, `cliente`, `empresa`, `servicio`, `proyecto`, `historial_estado`, etc. Django usa la Data API de Supabase y Auth + RLS para su API. Sus modelos `managed=False` **reflejan** la estructura existente, sin crear ni borrar sus tablas.
- **Supabase Storage** sigue guardando archivos públicos y privados bajo las reglas establecidas.
- **Django SQLite** es solo almacenamiento local de las tablas propias de Django (usuarios de `/django-admin/`, sesiones y enlaces `informacion.EnlaceInformativo`). Si configuras `DJANGO_DATABASE_URL`, esas **tablas propias de Django** pueden vivir también en PostgreSQL; no es obligatorio y requiere credenciales del servidor. No se comparten contraseñas de Supabase Auth con Django Admin.
- **Gmail/SMTP**: la versión JavaScript conserva la cola de Gmail Edge Function original. Django añade una prueba de correo `send_mail()` distinta, opcional y segura, sin sustituir ni duplicar el correo de producción.

## API Django REST Framework — tema OrderService

| Método y ruta | Acción | Seguridad |
|---|---|---|
| `GET /api/cotizaciones/` | Listar solicitudes existentes de Supabase (hasta 100) | Requiere `Authorization: Bearer <JWT Supabase>` y perfil interno activo |
| `POST /api/cotizaciones/` | Crear **solo cotización ficticia marcada PRUEBA SEFEL** | Administrador, token válido, `SUPABASE_SECRET_KEY` únicamente en servidor |
| `PATCH /api/cotizaciones/<uuid>/` | Actualizar estado y fechas, conservando historial de la base | Administrador validado por Supabase y RLS |
| `DELETE /api/cotizaciones/<uuid>/` | Eliminar solo las cotizaciones de QA permitidas por RLS | Administrador; no habilita borrar clientes reales |
| `POST /correo/prueba/` | `send_mail` de mailtest, enviado **al propio administrador** | Admin + SMTP configurado + flag de prueba habilitado |

En las peticiones API, el navegador **no** debe tener la clave secreta. La autenticación del usuario usa el JWT de Supabase; el servidor verifica la sesión y la fila `administrador`. El proyecto incluye serializadores y validaciones de datos con Django REST Framework.

## Formulario de Django /contacto/

El formulario implementa `CotizacionForm` con campos, `clean_telefono`, validación de RUT por dígito, `clean_archivos`, aceptación de datos y `{% csrf_token %}`. En POST, solo si es válido, Django remite la solicitud a la **Edge Function existente** `submit-request`; cuando devuelve un folio, se presenta al cliente. La respuesta de éxito **no se simula**.

Para los envíos públicos reales hay que configurar **Turnstile** y las variables privadas **en las funciones de Supabase** (`ACCESS_HASH_SECRET`, `TURNSTILE_SECRET`, `REQUIRE_TURNSTILE=true`, `ALLOWED_ORIGINS`). Configura en Django **`TURNSTILE_SITE_KEY`** con la clave pública; esa vista renderiza el widget y manda el token. Sin esta configuración es correcto que el servidor rechace cotizaciones con 503/403. No se ha eliminado la protección.

El formulario original del sitio sigue disponible desde la navegación tradicional; usa el mismo Supabase por JavaScript. Para revisar la materia de formularios de clase, abre `/contacto/`.

## Email de Django (mailtest)

El endpoint `/correo/prueba/` **no acepta destinatarios arbitrarios**. Solo un administrador autenticado puede probarlo, y la dirección de destino es el propio correo registrado. Configura las variables `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`, `EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend`, `SEFEL_ENABLE_EMAIL_TESTS=1`. Mantén esto apagado hasta terminar pruebas. `mailtest` usa Mailtrap; puedes usar Mailtrap para pruebas sin envíos reales. **No subas secretos ni contraseñas a GitHub**.

## GitHub y publicación

**GitHub Pages no puede ejecutar Python/Django**. La carpeta `frontend_estatico/` contiene la versión que puede seguir publicándose en Pages para mantener la web estática existente. Para ejecutar las vistas Django, DRF y `send_mail`, hay que desplegar **un servidor Python (Render, Railway, VPS, etc.)** con `gunicorn sefel.wsgi` y variables de entorno privadas. `Procfile` y el workflow `.github/workflows/django-ci.yml` son punto de partida para ese despliegue. Para activar CI al subir la carpeta v9 a tu repositorio, copia el workflow al directorio `.github/workflows/` del repositorio raíz.

Las claves de `config.js` son **públicas**; `SUPABASE_SECRET_KEY` y credenciales SMTP son **privadas** y nunca deben introducirse en los ficheros públicos del sitio.

## Pruebas disponibles

- `python manage.py check`
- `python manage.py test` — Formularios, RUT, consentimiento, serializer, API protegida, páginas, correo protegido.
- `node --experimental-strip-types --test tests/validaciones.test.mjs` — 6 pruebas originales del core TypeScript.
- `node --check static/sefel/js/app.js` — Comprobación de sintaxis JavaScript.

**Estado de comprobación en el entorno de entrega**: la sintaxis Python compila y las 6 pruebas JS pasan. No se pudieron ejecutar `python manage.py check/test` aquí porque el entorno carece de Django y no ofrece acceso al índice de paquetes. Ejecuta esos comandos en tu equipo con las dependencias instaladas antes de desplegar.

## Seguridad

No se cambió ninguna tabla de Supabase, usuario, secreto o función desplegada en esta adaptación. No se envían correos por instalar los archivos. Los accesos a datos privados deben pasar por permisos de Supabase Auth/RLS. La interfaz SPA conserva su actual sesión Supabase. El Django Admin nativo tiene gestión de usuarios separada y no es necesario para usar la intranet corporativa.

### Arranque guiado

En Windows puedes abrir `INICIAR_WINDOWS.bat` desde la carpeta extraída: crea el entorno virtual, instala requisitos, ejecuta migraciones de las tablas propias de Django y abre el servidor. En macOS/Linux usa `bash INICIAR_MAC_LINUX.sh`. Solo instala dependencias tras revisar `requirements.txt`; se requiere conexión a Internet para instalarlas la primera vez.

## Anexo v10.1 — Validaciones y sincronización de la web

La versión 10.1 conserva las aplicaciones Django del trabajo académico. Se actualizaron la plantilla SPA de Django y la carpeta `frontend_estatico` con las mismas reglas del prototipo revisado, mientras que el formulario de `/contacto/` ahora pide confirmar correo, región/comuna, prioridad y valida el contenido y las firmas de archivos con Pillow.

Se agregaron `contacto/validadores.py`, `proyectos/validadores.py`, `servicios/validadores.py`, tests y una migración preparada para Supabase. **No ejecutar el frontend v10.1 en modo real antes de desplegar la migración y la nueva función `submit-request`**. La migración agrega descripción de servicios, prioridad, reglas RLS y la función `create_request_v5`.

Se incorporó un `netlify.toml` que publica únicamente `frontend_estatico/`. Netlify no ejecuta Django. Para alojar Django necesitas un servidor Python y configurar sus variables de entorno.

Para repetir las pruebas una vez instaladas las dependencias: `python manage.py check` y `python manage.py test`. Para ejecutar pruebas JS: `node --experimental-strip-types --test tests/validaciones.test.mjs tests/validaciones_v10_1.test.mjs`.
