# Listado de cuentas de clientes — revisión antes de desplegar

**Este SQL es una propuesta no aplicada**. Está fuera de supabase/migrations porque debe validarse primero en un proyecto de prueba y generarse luego una migración formal con la CLI de Supabase. No ejecutar directamente en producción.

El 7 de diciembre de 2026, una consulta de solo lectura encontró cinco cuentas marcadas como registro de cliente, ninguna con correo confirmado y cero filas en public.cuenta_cliente. El RPC v1 une únicamente cuenta_cliente, por lo que muestra cero aunque haya registros de Auth en espera de activación.

La propuesta SQL incorpora el campo confirmado (true o false). Solo el administrador que pase la comprobación de permisos en base de datos puede leerla; no concede acceso a datos de cotizaciones ni privilegios de operador. Los valores de metadatos del usuario se emplean solo para presentación/clasificación, nunca para autorizar.

Antes de habilitar la pantalla actualizada:
1. Probar el SQL en una base de pruebas, con cuentas confirmadas y pendientes, administrador, operador y visitante, y revisar los avisos de seguridad de Supabase.
2. Crear una migración oficial mediante la CLI de Supabase y desplegarla de manera controlada.
3. Confirmar que la RPC v2 solo responde a administradores y no expone personal autorizado ni clientes que solo hicieron cotizaciones.
4. Validar que las cuentas pendientes se muestran como Pendiente de confirmación y no se consideran activas.
5. Comprobar el flujo existente que crea el perfil cliente al iniciar sesión tras la confirmación.

**No modificar en masa los usuarios de Auth ni marcar correos como confirmados artificialmente**.
