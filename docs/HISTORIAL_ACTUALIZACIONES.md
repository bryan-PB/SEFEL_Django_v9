# Historial de actualizaciones de SEFEL

Registro **documental** de los cambios integrados en la rama `main`, reconstruido a partir de los commits y las descripciones de Pull Requests del repositorio a fecha **3 de diciembre de 2026**.

- **Código y despliegue son distintos:** un commit en GitHub registra la modificación; la publicación de la interfaz depende del workflow de GitHub Pages. Algunas migraciones SQL y Edge Functions de Supabase requieren operaciones de despliegue por separado.
- Los enlaces de **PR** contienen la explicación técnica original y, cuando corresponde, pruebas, riesgos y notas de despliegue. **No se reescribieron los commits antiguos.**
- No se agregan contraseñas, tokens, direcciones personales de clientes ni datos de solicitudes.
- El archivo `CAMBIOS_10_1.md` conserva el historial específico de la versión 10.1; este documento complementa, no reemplaza, los demás.

## Índice de documentación especializada

| Tema | Documento existente |
|---|---|
| Estructura Django e integración académica original | [README principal](../README.md) y [TRAZABILIDAD_CLASES.md](../TRAZABILIDAD_CLASES.md) |
| Validaciones y catálogo v10.1 | [CAMBIOS_10_1.md](../CAMBIOS_10_1.md) |
| Publicación gratuita y configuración GitHub Pages | [GITHUB_PAGES_SEFEL.md](GITHUB_PAGES_SEFEL.md) |
| Notificaciones y programación de correos | [AUTOMATIZACION_CORREOS_SEFEL.md](AUTOMATIZACION_CORREOS_SEFEL.md) |
| Privilegios mínimos de operadores | [SEFEL_OPERATOR_SECURITY.md](../security/SEFEL_OPERATOR_SECURITY.md) |
| Seguridad de Turnstile | [CONFIGURACION_TURNSTILE.md](../CONFIGURACION_TURNSTILE.md) |
| Roles y pruebas con dos equipos | [ROLES_Y_PRUEBA_DOS_EQUIPOS.md](../ROLES_Y_PRUEBA_DOS_EQUIPOS.md) |

## 3 de diciembre de 2026 — Portal, autenticación, seguridad y publicación

### 25. Acceso de personal independiente y saludo por nombre — PR #19
- **Commit:** [`bd558a39d3a3`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/bd558a39d3a3) · [Detalles de PR #19](https://github.com/bryan-PB/SEFEL_Django_v9/pull/19).
- **Cambio:** se retira «Intranet» del menú público y se presenta «Iniciar sesión» como botón propio en el extremo derecho. Tras autenticar, el botón muestra «Hola, Nombre Apellido» usando el nombre del perfil autorizado en Supabase; en móvil se resume al primer nombre. Al cerrar sesión vuelve a «Iniciar sesión».
- **Seguridad y pruebas:** nombres insertados como texto, sin interpretar HTML; permisos y formularios existentes sin cambios.

### 24. Ocultar la configuración repetida de contraseña — PR #18
- **Commit:** [`b32905ca5abe`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/b32905ca5abe) · [PR #18](https://github.com/bryan-PB/SEFEL_Django_v9/pull/18).
- **Cambio:** «Seguridad de tu cuenta» deja de mostrarse por ser operador; se abre solo al activar una invitación, recuperar acceso o escoger «Cambiar contraseña». Disponible para administrador y operador.
- **Validaciones:** mínimo de 12 caracteres, confirmación coincidente y actualización mediante Supabase Auth. El flujo normal no reestablece la contraseña.

### 23. Fecha de emisión automática e inmutable — PR #17
- **Commit:** [`51f7529266e9`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/51f7529266e9) · [PR #17](https://github.com/bryan-PB/SEFEL_Django_v9/pull/17).
- **Cambio:** la fecha de emisión usa el día original de ingreso en la zona `America/Santiago` y queda bloqueada, incluso frente a cambios directos en PostgreSQL. Se completa la emisión faltante de registros históricos con su fecha original.
- **Editable:** solo la fecha de vencimiento puede ajustarse mediante RPC autorizada para administrador y operador; no puede preceder a la emisión. No se cambian folios ni estados.

### 22. Modos claro y oscuro — PR #16
- **Commit:** [`7255f28b49cc`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/7255f28b49cc) · [PR #16](https://github.com/bryan-PB/SEFEL_Django_v9/pull/16).
- **Cambio:** selector de sol y luna junto a «Solicitar cotización»; estilos para sitio público, formularios, intranet y diálogos. La preferencia se conserva por navegador mediante `localStorage`.
- **Detalles:** aplicación del tema antes de pintar la interfaz, opciones accesibles por teclado y compatibilidad móvil; no afecta datos de Supabase.

### 21. Confirmaciones visuales corporativas — PR #15
- **Commit:** [`d0a92aa37332`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/d0a92aa37332) · [PR #15](https://github.com/bryan-PB/SEFEL_Django_v9/pull/15).
- **Cambio:** las alertas nativas del navegador se sustituyen por diálogos propios de SEFEL. El borrado requiere dos etapas; el cierre de sesión pide confirmación y muestra aviso de salida.
- **Interfaz:** se oculta el banner de éxito «Entorno conectado a Supabase», manteniendo visibles los errores de configuración.

### 20. Estabilización de GitHub Pages — PR #14
- **Commit:** [`e4bceeec11cb`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/e4bceeec11cb) · [PR #14](https://github.com/bryan-PB/SEFEL_Django_v9/pull/14).
- **Cambio:** el workflow espera a que GitHub registre exactamente un artefacto válido antes de ejecutar `deploy-pages`, evitando errores por publicación prematura y artefactos duplicados.
- **Alcance:** solo automatización de despliegue; sin modificaciones de solicitudes ni backend.

### 19. Eliminación protegida y confirmación de salida — PR #13
- **Commit:** [`8d406edcd35b`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/8d406edcd35b) · [PR #13](https://github.com/bryan-PB/SEFEL_Django_v9/pull/13).
- **Cambio:** el administrador puede eliminar solicitudes desde la intranet mediante advertencia y escritura exacta del folio; se incluye limpieza de archivos asociados. Los operadores no reciben permiso de eliminación.
- **Seguridad:** RLS con comprobación `is_admin()`; confirmaciones adicionales para eliminar proyectos y desactivar servicios/operadores. Posteriormente PR #15 reemplazó sus diálogos del navegador por cuadros corporativos.

### 18. Correos transaccionales con identidad SEFEL — PR #12
- **Commit:** [`989d93e1c903`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/989d93e1c903) · [PR #12](https://github.com/bryan-PB/SEFEL_Django_v9/pull/12).
- **Cambio:** correos de confirmación de cotizaciones y alertas urgentes con plantilla HTML corporativa, logo, detalles de solicitud, texto alternativo y escapado seguro de contenido.
- **Alcance:** se refieren a las **notificaciones de cotizaciones** enviadas por el trabajador de correo. Los mensajes de **recuperación de contraseña de Supabase Auth** se personalizan aparte en el panel de Authentication → Email Templates; este commit no los cambia.

### 17. Automatización de correos — PR #11
- **Commit:** [`a3260b058fb5`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/a3260b058fb5) · [PR #11](https://github.com/bryan-PB/SEFEL_Django_v9/pull/11).
- **Cambio:** Supabase Cron programa el procesamiento periódico de notificaciones, con token privado en Vault, RPC de validación y reintentos controlados.
- **Operación:** seguir [la guía de automatización](AUTOMATIZACION_CORREOS_SEFEL.md). No se guarda el token privado en GitHub.

### 16. Migración de hosting a GitHub Pages — PR #10
- **Commit:** [`58d89ad24ac5`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/58d89ad24ac5) · [PR #10](https://github.com/bryan-PB/SEFEL_Django_v9/pull/10).
- **Cambio:** GitHub Pages pasa a publicar `frontend_estatico/` sin depender de créditos de Netlify. Supabase sigue administrando usuarios, solicitudes, archivos y Edge Functions.
- **Seguridad:** orígenes CORS exactos, configuración pública de Turnstile y enlaces de recuperación/invitación adecuados al dominio. [Guía de publicación](GITHUB_PAGES_SEFEL.md).

### 15. Permisos mínimos del operador — PR #9
- **Commit:** [`237f889695ba`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/237f889695ba) · [PR #9](https://github.com/bryan-PB/SEFEL_Django_v9/pull/9).
- **Cambio:** el operador mantiene acceso a solicitudes y cambios de estado, pero deja de consultar notificaciones administrativas, proyectos privados y otros datos reservados.
- **Seguridad:** RLS y permisos SQL más estrictos; se revocan privilegios excesivos como `TRUNCATE`. [Ver auditoría](../security/SEFEL_OPERATOR_SECURITY.md).

### 14. Redirección correcta al recuperar contraseña — PR #8
- **Commit:** [`920ff2d89c97`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/920ff2d89c97) · [PR #8](https://github.com/bryan-PB/SEFEL_Django_v9/pull/8).
- **Cambio:** la recuperación vuelve a la URL base del sitio, sin añadir `#admin` al parámetro `redirectTo`, evitando fragmentos de autenticación duplicados.

### 13. Normalización de enlaces de autenticación — PR #7
- **Commit:** [`77cf39f8636f`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/77cf39f8636f) · [PR #7](https://github.com/bryan-PB/SEFEL_Django_v9/pull/7).
- **Cambio:** tratamiento de enlaces que llegan con doble fragmento (`#admin#access_token`) para que el navegador procese la invitación o recuperación correctamente. La PR #8 completó la corrección del origen.

### 12. Restauración de sesión de operadores — PR #6
- **Commit:** [`f16ca9056eb8`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/f16ca9056eb8) · [PR #6](https://github.com/bryan-PB/SEFEL_Django_v9/pull/6).
- **Cambio:** actualización del panel al recibir eventos de sesión, invitación y recuperación de Supabase Auth; sincronización entre JavaScript estático y Django.

### 11. Recuperación de acceso de operadores — PR #5
- **Commit:** [`586c7e80ea80`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/586c7e80ea80) · [PR #5](https://github.com/bryan-PB/SEFEL_Django_v9/pull/5).
- **Cambio:** solicitud de enlace de recuperación por correo y pantalla para registrar una contraseña después de validar el enlace de Supabase.

## 2 de diciembre de 2026 — Roles, panel y operaciones

### 10. Validaciones al invitar operadores — PR #4
- **Commit:** [`a108dbffcfed`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/a108dbffcfed) · [PR #4](https://github.com/bryan-PB/SEFEL_Django_v9/pull/4).
- **Cambio:** mensajes de error por campo para nombres y correos, y validación equivalente en la Edge Function; rechaza nombres puramente numéricos y direcciones mal formadas.

### 9. Panel de intranet sincronizado en Django — PR #3
- **Commit:** [`00e5e14b3728`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/00e5e14b3728) · [PR #3](https://github.com/bryan-PB/SEFEL_Django_v9/pull/3).
- **Cambio:** plantillas y recursos Django muestran las mismas capacidades de intranet y roles que la interfaz estática. Prueba de carga del panel.

### 8. Incorporación del rol operador — PR #2
- **Commit:** [`febce632c8aa`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/febce632c8aa) · [PR #2](https://github.com/bryan-PB/SEFEL_Django_v9/pull/2).
- **Cambio:** personal operador puede consultar solicitudes y cambiar sus estados. Invitar, activar y desactivar operadores es responsabilidad del administrador; autenticación y permisos RLS.

### 7. Diagnóstico de errores Gmail
- **Commit:** [`f74a3f04d01b`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/f74a3f04d01b).
- **Cambio:** sincronización del trabajador de correo y conservación del motivo técnico de errores de Gmail, sin guardar credenciales ni tokens.
- **Nota:** registrado directamente como commit, sin PR independiente.

## 30 y 29 de noviembre de 2026 — Formularios, cotizaciones y despliegue

### 6. Turnstile para cotizaciones — 30 de noviembre
- **Commit:** [`b727efd96fd6`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/b727efd96fd6).
- **Cambio:** verificación anti-bots antes del envío; el servidor valida hostname y acción del token. Configuración y pruebas documentadas en [CONFIGURACION_TURNSTILE.md](../CONFIGURACION_TURNSTILE.md).

### 5. Validaciones y servicios de SEFEL 10.1 — PR #1 — 30 de noviembre
- **Commit:** [`6ac388981040`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/6ac388981040) · [PR #1](https://github.com/bryan-PB/SEFEL_Django_v9/pull/1).
- **Cambio:** reglas de nombres, RUT, descripciones y archivos; confirmación de correo, región/comuna, prioridad y catálogo administrable de servicios.
- **Base de datos:** migración preparada para campos y funciones de la versión. [Detalle original](../CAMBIOS_10_1.md).

### 4. Configuración de publicación Netlify — 29 de noviembre
- **Commit:** [`56a1d1571322`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/56a1d1571322).
- **Cambio:** ajuste de `scripts/build_public.sh` y `netlify.toml` para servir solo el frontend estático; Django no se ejecuta en Netlify.

## 26 de noviembre de 2026 — Fundación del repositorio

### 3. Preparación inicial de GitHub Pages
- **Commit:** [`8f65549fd477`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/8f65549fd477).
- **Cambio:** primer workflow de publicación estática y guía de dominio GitHub Pages (`GUIA_DOMINIO_SEFEL.md`). Posteriormente PR #10 completó la migración de hosting.

### 2. `Actualizacion_9` (sin diferencias de código)
- **Commit:** [`bf742d61cb8e`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/bf742d61cb8e).
- **Observación verificada:** este commit contiene **0 archivos modificados, 0 líneas añadidas y 0 eliminadas** respecto de su padre. Se conserva por trazabilidad; no se atribuyen cambios que GitHub no registra.

### 1. Primer commit: integración inicial Django + SEFEL
- **Commit:** [`3c273533f346`](https://github.com/bryan-PB/SEFEL_Django_v9/commit/3c273533f346).
- **Cambio:** estructura de aplicaciones Django, API de cotizaciones, formularios, modelos espejo de Supabase, plantillas, frontend estático, recursos de marca, pruebas, scripts de arranque y README.
- **Contexto:** integración académica original explicada en el [README](../README.md) y [TRAZABILIDAD_CLASES.md](../TRAZABILIDAD_CLASES.md).

---

## Cómo documentar las próximas actualizaciones

Al abrir una PR, utilizar la [plantilla del repositorio](../.github/pull_request_template.md). Registrar:

1. **Objetivo:** problema o necesidad.
2. **Modificaciones:** secciones y archivos tocados, distinguiendo interfaz, API, SQL y configuración.
3. **Seguridad y datos:** permisos, autenticación, migraciones y posibles efectos sobre registros existentes.
4. **Pruebas:** casos ejecutados y resultados; identificar explícitamente verificaciones pendientes.
5. **Publicación:** indicar si basta publicar Pages o si también se requiere aplicar cambios manuales en Supabase/Cloudflare.

No alterar los mensajes de commits anteriores para añadir notas: usar nuevas entradas en este historial y enlazar la PR correspondiente. Esta estrategia mantiene todos los hashes y la trazabilidad del proyecto.
