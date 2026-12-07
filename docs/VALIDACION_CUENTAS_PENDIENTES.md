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

## Ajustes del frontend preparados para la publicación

La pantalla de inicio de sesión incluye **«Reenviar confirmación de correo»**, utilizando `supabase.auth.resend({type:'signup',email,options:{emailRedirectTo}})` después de validar el correo. Hay una espera de 60 segundos por sesión de navegador para limitar pulsaciones repetidas; Supabase sigue aplicando sus propios límites de envío. El mensaje es genérico y no revela si existe la cuenta. No se han enviado correos reales durante el desarrollo.

Después de registrar un nuevo cliente, su correo queda introducido en el formulario de acceso para facilitar la confirmación. **Ningún perfil de cliente se crea sin iniciar sesión con el correo confirmado.**

Mientras la función `list_registered_clients_v2` no esté disponible, el frontend sigue consultando `list_registered_clients` pero muestra un aviso **«Directorio parcial»**. Si no hay perfiles registrados, la tabla ya no informa incorrectamente que no existe ninguna cuenta: explica que la función antigua no incluye las cuentas que están esperando confirmar el correo. Una vez habilitada la RPC v2, podrá mostrar tanto `Confirmada` como `Pendiente de confirmación`.

Regresión automática: `tests/client-confirmation.test.mjs` prueba el reenvío con un Auth simulado, su límite de un minuto, la validación, el estado de demostración, los errores sin revelar usuarios y el comportamiento de la tabla con RPC v1/v2. No equivale a comprobar la entrega de correos reales.

Referencia del método de Supabase: https://supabase.com/docs/reference/javascript/auth-resend
