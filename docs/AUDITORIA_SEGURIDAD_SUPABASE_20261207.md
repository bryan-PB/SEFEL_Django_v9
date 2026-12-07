# Revisión inicial de seguridad Supabase — 7 de diciembre de 2026

**Alcance:** solo lectura. No se han modificado roles, permisos, Auth ni datos de producción.

## Hallazgos de Supabase Security Advisors

| Hallazgo | Nivel | Evaluación inicial |
| --- | --- | --- |
| 5 tablas con RLS habilitado sin políticas | Información | Sin políticas, el acceso anónimo/autenticado normalmente se deniega. Revisar si es intencional en proveedor, proyecto_proveedor, proyecto_trabajador, solicitud_rate y trabajador. |
| 6 funciones SECURITY DEFINER invocables por authenticated | Advertencia | No implica vulnerabilidad por sí sola. Requiere revisar autorización en cada función antes de revocar EXECUTE. |
| Comprobación de contraseñas filtradas deshabilitada | Advertencia | Recomendada para Supabase Auth, tras comprobar disponibilidad y posibles efectos en el registro. |

Se revisaron por SQL de solo lectura las funciones:
- change_request_expiry: comprueba is_admin() o is_operator(), restringe fecha mínima.
- change_request_status: comprueba is_admin() o is_operator() y conjunto permitido de estados.
- is_admin, is_operator e is_staff: usan auth.uid() y la tabla de personal activo.

**Importante:** las funciones de edición de solicitudes parecen incluir controles de rol en el servidor. Las advertencias deben contrastarse con pruebas de permisos como usuario cliente, operador, administrador y sesión desactivada antes de cambiar sus GRANT.

No se ha aplicado ninguna modificación SQL por esta revisión.

## Comprobaciones pendientes antes de publicar

1. Ejecutar pruebas de lectura y escritura con usuarios de prueba de cada rol, sin utilizar solicitudes reales.
2. Confirmar que un operador desactivado no puede invocar operaciones sensibles con una sesión antigua.
3. Evaluar exposición de la RPC de listado y su filtro de administrador.
4. Comprobar que los buckets de adjuntos son privados y solo generan URL firmada tras autorización.
5. Revisar si la protección de contraseñas filtradas puede habilitarse en Auth.
6. En las funciones OTP nuevas, comprobar GRANT solo a service_role, esquema privado y límites de tasa.

## Documentación oficial
- https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable
- https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
- https://supabase.com/docs/guides/auth/password-security


## Ampliación — roles, revocación y archivos privados

Inspección de solo lectura del esquema productivo:
- is_admin(), is_operator() e is_staff() consultan public.administrador y exigen activo=true y rol autorizado. No usan metadatos editables para dar privilegios.
- solicitud_ver, cliente_ver y archivos_ver consultan is_staff().
- La política storage_intranet_lectura exige is_staff() para el bucket privado adjuntos.
- change_request_status y change_request_expiry exigen is_admin() o is_operator() en PostgreSQL.
- La función Edge staff-management vuelve a consultar el usuario autenticado y exige un administrador activo antes de gestionar operadores.

Prueba automatizada (PostgreSQL sintético, no producción): tests/sql/staff-access.sql verifica los perfiles administrador, operador activo/desactivado/reactivado, consulta y cliente. Reproduce también el control de lectura de Storage; un operador desactivado pierde permisos aunque se mantenga el mismo identificador de sesión.

Mejora de frontend en la rama: al recuperar foco o volver a una pestaña visible, SEFEL revalida el perfil; si pierde autorización, borra los datos privados del estado y del DOM. Un contador de versión de permisos impide que una respuesta HTTP antigua vuelva a mostrar esos datos. No se hacen consultas en cada pulsación de tecla.

Riesgo adicional: antes, al visualizar la solicitud, SEFEL emitía enlaces firmados para cada adjunto con 300 segundos de vigencia. La desactivación de un operador no revoca necesariamente una URL previamente firmada. Además, las copias ya descargadas no pueden recuperarse. La rama sustituye esas URLs por descargas autenticadas bajo demanda usando supabase.storage.from('adjuntos').download(path), de modo que Supabase comprueba RLS en cada solicitud de descarga. El bucket sigue siendo privado; no se alteran enlaces públicos del portafolio.

Límites: las descargas completadas antes de revocar acceso y archivos guardados en el equipo no pueden retirarse con esta corrección. Las pruebas integradas de Storage y sesiones reales siguen pendientes de staging.

Referencias:
- https://supabase.com/docs/guides/storage/serving/downloads
- https://supabase.com/docs/guides/storage/cdn/smart-cdn
- https://supabase.com/docs/guides/database/postgres/row-level-security

## Invitaciones de operadores: Auth y Personal autorizado

Hallazgo de código: la invitación original enviaba primero el correo con `auth.admin.inviteUserByEmail` y luego intentaba crear una fila en `public.administrador`. Si fallaba la segunda operación, el usuario podía quedar creado en Auth, sin acceso a Personal autorizado. El envío del enlace no garantiza su recepción.

**Revisión de producción de solo lectura (7 de diciembre de 2026):** se contaron tres cuentas ligadas a `administrador`, sin invitaciones con `invited_at` y sin perfil de personal o cliente. Esta comprobación agregada no identifica ni modifica cuentas y no demuestra que el inicio de sesión de todos los operadores sea correcto.

Corrección preparada en rama:
- `supabase/functions/_shared/staff-invitation.ts` verifica que Auth devuelva una invitación realmente nueva, no una cuenta preexistente ni una cuenta ya confirmada.
- Antes de conceder permisos, comprueba que Auth devolvió una invitación nueva y que el usuario no tiene perfil en `administrador` ni en `cuenta_cliente`.
- Si guardar `administrador` parece fallar, vuelve a consultar el perfil: si la fila correcta ya existe (mismo usuario, correo, nombre y rol operador activo), reconoce que la operación fue completada aunque se perdiera la respuesta.
- **No borra automáticamente ninguna cuenta de Supabase Auth.** Si no puede comprobar el resultado definitivo, muestra **revisión manual** y advierte que no se debe enviar otra invitación a ese correo hasta investigar. Esto elimina una condición de carrera entre la verificación del perfil y su eliminación.
- `set_active` exige un booleano real y confirma que la actualización del operador afectó un registro. No puede activar administradores ni otros tipos de usuario.
- La invitación redirige solamente al origen que está en la lista de sitios permitidos. Esto permite staging sin una redirección automática a la página de producción.
- `tests/staff-invitation.test.mjs` incluye escenarios de éxito, Auth fallido, error PostgreSQL, fallos parciales, comprobación de registros ya creados, usuario preexistente, cuenta cliente y verificación imposible.

**Procedimiento de revisión manual (sin alterar automáticamente cuentas):** comparar la identidad en Supabase Auth con el registro de Personal autorizado, comprobar si corresponde a una invitación pendiente y no a una cuenta de cliente, revisar confirmación de correo y registros de intentos de acceso, y decidir si se debe reenviar invitación o realizar una reparación administrativa controlada. Nunca convertir automáticamente una cuenta registrada de cliente en operador solo porque el correo coincida.

Estado: **código sin desplegar; pruebas con dobles simulados**. No se enviaron invitaciones reales ni se eliminaron usuarios de producción en esta etapa.

### Ajuste de seguridad del 7 de diciembre de 2026

La compensación automática que eliminaba cuentas de Auth se retiró de la rama. Si se pierde la respuesta de PostgreSQL, se puede desconocer temporalmente si el perfil se creó: una lectura seguida de un borrado tiene una condición de carrera y podría eliminar una identidad legítima. El procedimiento actual solo recupera el estado cuando se confirma el perfil exacto, o devuelve revisión manual; no realiza borrados.

Pendiente para staging: ejecutar dos solicitudes de invitación simultáneas, retrasar respuestas de PostgreSQL y comprobar que solo un operador queda autorizado; ensayar también correo confirmado antes de finalizar la invitación. La consulta previa de perfiles no constituye una transacción atómica entre Auth y `administrador`.

## Cierre adicional: información privada retenida en el navegador

Se identificaron dos rutas que no estaban cubiertas por la limpieza de permisos:

1. Los elementos `project-client` y `assets-project` conservaban nombres y correos de clientes, y nombres de proyectos, incluso después de borrar tablas y matrices de JavaScript. Ahora se vacían sus opciones y se restablecen los formularios administrativos; también se limpia el listado de archivos del proyecto, la búsqueda de clientes y los datos del panel de servicios.
2. `renderAssets()` podía recibir una respuesta tardía con nombres de archivos privados y escribirlos en el DOM después de que el operador perdiera permisos o cambiara de proyecto. Ahora verifica la versión de autorización, el rol, el estado de sesión y el proyecto actualmente seleccionado **después de recibir la respuesta**.

Se encontró además una carrera al restaurar sesiones de Auth: una comprobación de personal que comenzó antes de `SIGNED_OUT` podía devolver un perfil activo después del cierre de sesión. Se añadió `authViewCheckId`, que invalida verificaciones anteriores al entrar, salir o recuperar una sesión. La comprobación de Auth obtiene el perfil en variables locales y **solo publica el estado global si ninguna operación más reciente lo invalidó**. El cierre de sesión borra inmediatamente los datos privados mientras espera a Supabase.

`tests/staff-revocation.test.mjs` reproduce estas carreras con promesas controladas: respuesta tardía de archivos tras revocación, cambio de proyecto durante consulta, respuestas atrasadas de `getUser`, perfil de administrador y creación de perfil cliente, además de verificar que un administrador activo sigue iniciando sesión normalmente. Se actualizaron las pruebas existentes de sesión, roles y saludo para incluir la versión de autorización.

**Límite:** estas medidas evitan la reexposición accidental desde el DOM o la memoria del frontend, pero no pueden borrar descargas ya guardadas ni invalidan por sí mismas un token JWT. La autorización del backend y las políticas RLS continúan siendo la protección principal.

No se modificaron las políticas ni los datos de Supabase durante estas correcciones.
