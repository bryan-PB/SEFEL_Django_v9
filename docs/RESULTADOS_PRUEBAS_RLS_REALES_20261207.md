# SEFEL — Resultados de pruebas de permisos sobre Supabase real

Fecha: **7 de diciembre de 2026**. Proyecto: `sefel-web`.

## Alcance

Se utilizaron **transacciones PostgreSQL READ ONLY** en el proyecto existente. Cada consulta seleccionó `SET LOCAL ROLE anon` o `SET LOCAL ROLE authenticated`, junto con una identidad de prueba para `auth.uid()` cuando correspondía. Esto comprueba las políticas de la base de datos en sus condiciones reales, sin enviar correos, crear usuarios, insertar cotizaciones, modificar permisos ni dejar registros temporales.

**No se utilizaron tokens de sesión reales.** Estas comprobaciones no reemplazan un inicio de sesión en un navegador ni la interacción HTTP con Storage.

Los identificadores Auth existentes se usaron solo durante la ejecución y **no se guardan en este documento**.

## Resultados observados

| Caso | Rol simulado | is_staff | Solicitudes visibles | Clientes visibles | Adjuntos visibles (tabla) | Objetos visibles de bucket adjuntos | Resultado |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| RLS-01 | authenticated, usuario inexistente | no | 0 | 0 | 0 | 0 | Aprobado |
| RLS-02 | authenticated, operador inactivo | no | 0 | 0 | 0 | 0 | Aprobado |
| RLS-03 | authenticated, operador activo | sí | 8 | 6 | 2 | 2 | Aprobado |
| RLS-04 | authenticated, administrador activo | sí | 8 | 6 | 2 | 2 | Aprobado |
| RLS-05 | anon | sin permiso de ejecutar is_staff() directamente | 0 | 0 | 0 | 0 | Aprobado |

Pruebas adicionales:
- **RLS-06:** operador inactivo no pudo ejecutar `change_request_status` (SQLSTATE 42501). Aprobado.
- **RLS-07:** operador inactivo no pudo ejecutar `change_request_expiry` (SQLSTATE 42501). Aprobado.
- **RLS-08:** operador inactivo no pudo ejecutar `list_registered_clients` (SQLSTATE 42501). Aprobado.
- **RLS-09:** operador activo, sin permisos de administrador, no pudo consultar `list_registered_clients`. Aprobado.
- **RLS-10:** usuario sin permisos de personal no pudo consultar `list_registered_clients`. Aprobado.
- **RLS-11:** administrador activo pudo invocar `list_registered_clients`, que devuelve 0 cuentas con perfil. Aprobado.
- **RLS-12:** usuario sin permisos de personal no pudo leer personal, notificaciones ni perfiles de cliente. Aprobado.
- **RLS-13:** operador inactivo no pudo leer notificaciones ni perfiles de cliente; conservó visibilidad de su propia fila de personal (para consultar su estado). Comportamiento esperado.

Comprobación final de registros, después de las pruebas: 8 solicitudes, 6 clientes de cotizaciones, 2 adjuntos de solicitud, 2 objetos en Storage, 3 perfiles de personal, 0 perfiles `cuenta_cliente`, 5 usuarios marcados como clientes en Auth. Las pruebas no hicieron escrituras; **no hay cuentas de prueba que limpiar**.

## Ejemplo para reproducir de manera controlada

Sustituir `<UUID_PERSONAL_AUTORIZADO>` por un UUID autorizado para pruebas y **no incluir el UUID en commits**. Solo ejecutar en una sesión SQL administrativa de prueba, nunca como código del navegador:

```sql
BEGIN TRANSACTION READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','<UUID_PERSONAL_AUTORIZADO>',true);
SELECT public.is_staff(),
       (SELECT count(*) FROM public.solicitud) AS solicitudes,
       (SELECT count(*) FROM public.archivo_solicitud) AS adjuntos,
       (SELECT count(*) FROM storage.objects WHERE bucket_id='adjuntos') AS objetos;
ROLLBACK;
```

## Limitaciones y próximos pasos

- La RLS actual de lectura protege correctamente estas rutas en las pruebas SQL. Falta probar **sesiones HTTP reales** de Auth, descargas desde Supabase Storage, manejo de tokens caducados y reintentos de invitación, preferentemente en staging.
- Las RPC `SECURITY DEFINER` de cambios de estado y directorio están expuestas a `authenticated`, pero realizan comprobaciones explícitas del rol; las pruebas denegaron las operaciones no autorizadas. Supabase mantiene avisos de auditoría generales por esa exposición.
- El proyecto mantiene desactivada la protección de contraseñas filtradas; su activación debe revisarse según la política de Auth y el impacto en cuentas existentes.
- **Staging aún no existe:** intentar crear una rama a través de Supabase solicitó confirmación previa del coste. No se creó ninguna rama y no se incurrió en gastos desde esta sesión.
- Las nuevas mejoras del PR #25, incluido OTP y recuperación de folios, **no** se probaron contra las tablas productivas porque siguen sin desplegarse. Las baterías de PostgreSQL y Deno del PR son independientes.

Referencias de Supabase:
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/deployment/branching
- https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection
