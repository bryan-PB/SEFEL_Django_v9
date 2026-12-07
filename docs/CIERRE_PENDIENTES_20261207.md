# SEFEL — Cierre de pendientes y condiciones para habilitar el sitio

Fecha: 7 de diciembre de 2026. Rama: `fix/validacion-cotizaciones-20261207`, PR #25 (borrador).

## Qué quedó implementado en código y sometido a CI

1. **Directorio completo de clientes.** La RPC `public.list_registered_clients_v2` devuelve cuentas Auth con marca de registro, incluso antes de confirmar su correo, y cuentas con perfil `cuenta_cliente`. Excluye el personal y las fichas de personas que únicamente enviaron cotizaciones. Verifica `auth.uid()` e `is_admin()` dentro de SQL. El contrato `tests/sql/client-directory-v2.sql` comprueba cuentas confirmadas/pendientes, búsqueda, paginación y rechazo de usuarios no administradores.
2. **Correos de confirmación de cuentas.** Supabase Auth genera la verificación y ofrece reenvío desde la página. No se crea un perfil de cliente hasta que el correo se confirma y el usuario inicia sesión. La UI diferencia claramente el directorio parcial antiguo de la consulta completa propuesta.
3. **Verificación de buzones para cotizaciones de visitantes.** OTP de seis dígitos, caducidad de diez minutos, bloqueo y límites en PostgreSQL, y Gmail/Turnstile en Edge; sin crear una cuenta Auth para el visitante. El frontend detecta códigos vencidos y deja solicitar otro sin borrar los datos.
4. **Compatibilidad de migración OTP.** `docs/sql/email_verificacion_cotizaciones_staging.sql` agrega `prechecks` y `submission_id` incluso si la tabla ya existía. Se conserva un desafío antiguo simulado y se prueba la aplicación repetida del SQL.
5. **Dobles envíos.** Un bloqueo del formulario impide peticiones simultáneas por doble clic. Para fallos de conexión, la recuperación de folios usa comprobante privado y un UUID estable con inserción idempotente en PostgreSQL; el código está preparado, todavía requiere desplegar las RPC y banderas correspondientes.
6. **Adjuntos incorrectos o asociados a otra solicitud.** Se valida firma, estructura, MIME, extensión y tamaño, se vincula el comprobante al SHA-256 de los bytes y se comprueba que `ruta_storage` comience por el UUID exacto de la cotización y contenga un nombre UUID y una extensión permitida. Los SQL abortan la operación si se intenta una ruta de otra solicitud. Storage privado y descargas autenticadas.
7. **Autorización y sesiones.** RLS deniega consultas privadas para usuarios sin permiso y operadores desactivados. La intranet limpia menús y datos privados al perder permisos e ignora respuestas tardías que podrían restaurar información de una sesión anterior.
8. **Búsqueda/fechas/errores.** Búsqueda y paginación del lado del servidor, emisión basada en hora de Chile, validaciones y foco en campos erróneos.
9. **Compatibilidad de publicación.** Los cambios de DOCX, OTP, recuperación de recibos y instantáneas están desactivados inicialmente para no exigir columnas/Storage no publicados. Los Deploy Previews de Netlify operan en `mode:'demo'`, sin conexión a los datos reales.


## Actualización de producción — directorio V2 integrado

**7 de diciembre de 2026, 22:58 UTC.** Siguiendo la autorización para continuar, se aplicó a Supabase `sefel-web` únicamente la migración aditiva `sefel_client_directory_v2_admin_only` (registrada en el historial de migraciones como versión `20261207225846`).

- `public.list_registered_clients_v2` **ya existe en producción**. Devuelve 5 cuentas registradas en Auth, todas pendientes de confirmar correo. Solo devuelve nombre, correo, fecha de creación y estado de confirmación al administrador con sesión válida.
- Prueba real posterior: administrador activo pudo consultar el directorio; operador activo, visitante y usuario sin permisos recibieron denegación. `anon` no tiene permiso de ejecución. Ningún cliente puede consultar el directorio administrativo.
- Los datos antes y después se mantienen: 8 usuarios Auth, 0 perfiles en `cuenta_cliente`, 8 solicitudes y 2 registros de adjuntos. No se crearon ni confirmaron cuentas.
- Reversión sin pérdida de datos: `docs/sql/rollback_directorio_clientes_v2.sql`. Solo elimina la función. El frontend corregido incluye fallback al directorio antiguo si vuelve a no existir.
- El aviso de seguridad `authenticated_security_definer_function_executable` ahora incluye también esta nueva función porque la API permite invocarla bajo el rol `authenticated`. Es **intencional** para que el administrador pueda usarla; la función ejecuta una comprobación explícita `auth.uid()` e `is_admin()`, que se probó frente a usuarios no autorizados. No se han eliminado otros avisos del proyecto.
- **La página principal todavía usa el frontend de `main`.** Solo se desplegó SQL de lectura. El frontend corregido del PR #25 sigue sin fusionarse, y la vista previa continúa en modo demostración.

El resto de las migraciones de OTP, recuperación de folios, Word DOCX, snapshots y las funciones Edge nuevas **no están activas ni desplegadas por esta intervención**.

## Condiciones de integración aún necesarias

**Estas acciones NO se han ejecutado en el proyecto productivo ni se completan con GitHub Actions por sí solas:**

- **Directorio v2 (instalado):** la RPC ya está desplegada y sus permisos fueron comprobados. **Falta publicar el frontend** que la consulta para que el administrador vea las cinco cuentas pendientes. El directorio v1 continúa limitado.
- **OTP de visitantes:** configurar Gmail OAuth y secretos Edge, dominio Turnstile autorizado, instalar las RPC privadas de desafío, cuotas y comprobantes, y habilitar las banderas del frontend/servidor de forma coordinada. No afirmar que los buzones son reales o verificados mientras la integración siga desactivada.
- **Adjuntos DOCX:** actualizar restricción SQL, Edge y los MIME admitidos por el bucket privado antes de activar `allowQuoteDocx` y `ENABLE_QUOTE_DOCX` juntos. JPG/PNG/PDF permanecen habilitados.
- **Confirmación e invitaciones:** probar recepción de email y apertura de enlaces con las cuentas del propietario. No confirmar artificialmente usuarios ni eliminar automáticamente cuentas Auth si falla una invitación.
- **RUT empresarial:** validar el dígito verificador no certifica la propiedad de la empresa. Para acreditar identidad se necesita un proceso de comprobación por una fuente oficial o revisión documental.
- **Nombres y descripciones:** ningún algoritmo de reglas garantiza detectar todos los textos sin sentido; las pruebas manuales/semánticas seguirán siendo necesarias.
- **Responsive y errores de conexión:** realizar pruebas reales en móvil y provocar desconexiones/interrupciones controladas cuando el propietario tenga la página publicada.

## Orden de activación y reversión

1. Revisar respaldos, estado de la versión publicada y CI del PR. Mantener sin modificar la página productiva mientras no esté validada.
2. **Directorio V2 completado en la base de datos.** Confirmar, al publicar la interfaz, que la intranet muestre las cinco cuentas pendientes; no migrar usuarios a la fuerza.
3. Desplegar coordinadamente las migraciones de comprobantes, OTP y contactos; configurar los secretos y conservar las banderas inicialmente desactivadas.
4. Activar por fases los componentes dependientes y comprobar entrega de emails, adjuntos y reintentos usando registros de prueba identificables.
5. Finalmente autorizar publicación del frontend y prueba manual. Si aparece un error, desactivar primero banderas de las funciones nuevas y volver al despliegue previo. **No borrar cotizaciones ni usuarios válidos para revertir cambios.**

Las pruebas automatizadas son necesarias pero no sustituyen la comprobación completa de los servicios externos. Las propuestas SQL de este documento siguen en revisión y no deben ejecutarse a ciegas en producción.
