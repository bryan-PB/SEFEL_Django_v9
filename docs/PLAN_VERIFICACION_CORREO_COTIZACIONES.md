# Verificación de correo para cotizaciones de visitantes — diseño pendiente de implementar

**Estado:** Diseño, no implementado ni desplegado.

SEFEL usa Supabase Auth para cuentas registradas y una Edge Function pública para cotizaciones. Las cotizaciones de visitantes **no deben crear una cuenta** en `auth.users`. Por tanto, se debe implementar la confirmación del buzón como mecanismo separado de Auth.

## Flujo propuesto

1. El visitante completa el formulario y pasa validaciones estructurales y Turnstile.
2. Una Edge Function protege la tasa de solicitud por IP y correo; almacena una solicitud temporal sin folio definitivo.
3. Se genera un código de seis dígitos mediante `crypto.getRandomValues`, se guarda solo su HMAC con secreto de servidor, asociado a un identificador de desafío, correo y caducidad de 10 minutos.
4. Gmail API envía el código a la dirección introducida. Nunca se muestra el código en registros de consola ni en respuestas del servidor.
5. El usuario introduce el código. Otra función verifica de manera atómica el código, la caducidad y el límite de 5 intentos; evita la reutilización del mismo desafío.
6. Después de verificar, se registra una única cotización definitiva mediante un mecanismo idempotente, se asigna el folio y se asocian los adjuntos privados.
7. Si Gmail no está disponible, se informa un error y **no se presenta la solicitud como registrada**. Se conserva el borrador en el navegador sin incluir secretos.

## Controles imprescindibles

- No usar `auth.signInWithOtp` con creación automática de cuentas para visitantes.
- Evitar la enumeración de cuentas o correos existentes.
- No hacer llamadas públicas a la clave secreta de Supabase ni guardar tokens de Gmail en la web.
- Protección por Turnstile, límites de solicitudes, expiración, HMAC, intentos máximos y registro de errores sin datos sensibles.
- Separar la verificación del correo (control del buzón) de la existencia legal de la empresa o el nombre.
- Ejecutar las migraciones y las pruebas únicamente en ambiente de staging antes de activar la opción en producción.

**No bloquear cotizaciones en la versión actual con un requisito OTP incompleto.** El envío actual permanece sin este mecanismo hasta que la implementación esté probada y desplegada como conjunto.
