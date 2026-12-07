# Verificación de correo para visitantes de SEFEL

**Estado a 7 de diciembre de 2026: implementación preparada en rama, INACTIVA.**
No se ha instalado la tabla SQL ni se han desplegado nuevas funciones a Supabase.
Las cotizaciones actuales de producción siguen funcionando sin este nuevo paso.

## Qué hace la implementación

- El navegador comprueba datos y archivos antes de solicitar un código.
- La función quote-email-challenge comprueba Turnstile, la dirección de correo, los límites de envío y Gmail OAuth.
- Los intentos fallidos de código no consumen la cuota de cinco cotizaciones por hora; solo un código correcto permite contabilizar el intento de envío.
- Envía un código aleatorio de **seis dígitos** a la dirección indicada. Supabase almacena solo una huella HMAC del código y del correo, sin convertir al visitante en una cuenta de Auth.
- El cliente introduce el código, vuelve a completar Turnstile (los tokens no pueden reutilizarse) y confirma.
- submit-request valida el correo y consume el código de forma atómica antes de guardar adjuntos y registrar la solicitud definitiva.
- Un error del código no genera un folio. La validación OTP caduca en 10 minutos, limita a 5 intentos y permite máximo 3 desafíos por IP y por correo en 15 minutos.
- Ante error al guardar archivos o la solicitud tras consumir un código, el visitante debe pedir uno nuevo. Se conserva la información del formulario.
- Los desafíos cancelados por error del envío Gmail permanecen inutilizados en el registro de tasa de peticiones.

## Archivos afectados

- supabase/functions/_shared/email-otp.ts: normalización, CSPRNG y HMAC.
- supabase/functions/quote-email-challenge/index.ts: solicitud y envío de código Gmail.
- supabase/functions/submit-request/index.ts: consumo del desafío antes de insertar.
- docs/sql/email_verificacion_cotizaciones_staging.sql: tabla privada y RPC con permisos restringidos. **NO ejecutado**.
- frontend_estatico/index.html y frontend_estatico/app.js: etapa de código y recuperación de errores.
- frontend_estatico/config.js: flag pública quoteEmailVerification = false.
- supabase/config.toml: endpoint quote-email-challenge sin verificación JWT, protegido por Turnstile y las verificaciones del servidor.
- tests/email-otp.test.mjs: regresiones y contratos de seguridad.
- docs/sql/activar_adjuntos_docx_staging.sql: función create_request_v4 y restricción de archivo_solicitud compatibles con DOCX (NO aplicado).
- supabase/config.toml: bucket privado adjuntos admite DOCX en local/staging; no cambia automáticamente el bucket actual de producción.

## Orden para activar de forma segura (staging, no producción)

1. Crear o utilizar un proyecto Supabase de pruebas aislado, sin datos de clientes reales.
2. Revisar tanto docs/sql/email_verificacion_cotizaciones_staging.sql como docs/sql/activar_adjuntos_docx_staging.sql; crear migraciones formales con la CLI Supabase vigente. Aplicar **en staging** y verificar privilegios, RLS y que las funciones se ejecutan solo como service_role.
3. Implementar la limpieza de desafíos antiguos (por ejemplo, mediante Supabase Cron), y comprobar que no aumenta sin límite la tabla.
4. Configurar en el proyecto de staging los secretos **EMAIL_OTP_HASH_SECRET** (aleatorio, mínimo 32 caracteres) y los secretos Gmail existentes, sin copiarlos a GitHub ni al navegador.
5. Configurar Turnstile para el dominio de staging y los orígenes permitidos.
6. Desplegar quote-email-challenge y la nueva versión de submit-request en **staging**. Probar el flujo con **ENABLE_QUOTE_EMAIL_OTP=true**.
7. En una copia del frontend de staging, activar **quoteEmailVerification: true**. Comprobar: correo válido, correo mal escrito, código incorrecto, cinco intentos, expiración, segunda verificación Turnstile, dos envíos simultáneos, cargas de archivos fallidas y bloqueo de clientes/operadores no autorizados.
8. Verificar que no se crean filas en auth.users para visitantes que únicamente cotizan, y que no se filtran códigos ni secretos a consola, URL o logs.
9. Solo después de aprobar pruebas, coordinar la activación del backend y frontend en producción para que ninguna etapa quede desincronizada. Revisar backups, rollback y métricas.

### Importante para el despliegue

- Si la Edge Function exige código pero el frontend aún no lo solicita, **las cotizaciones fallarán**.
- Si la interfaz solicita código pero el servidor todavía no verifica, el usuario verá un paso innecesario.
- La opción permanece desactivada por defecto intencionalmente.
- Gmail API confirma **aceptación para procesamiento**, no la recepción definitiva en la bandeja.
- El código prueba control temporal del buzón, pero **no demuestra la identidad civil ni que una empresa exista**.
- Los tokens Gmail anteriormente visibles en capturas deberían revocarse y rotarse si pudieron quedar expuestos.

## Pruebas y limitaciones pendientes

Las pruebas unitarias de helpers y contratos se ejecutan en GitHub CI. No sustituyen pruebas reales de Gmail, captcha, RPC SQL, almacenamiento ni flujos de usuario en staging.
La tabla se diseñó con límite de solicitudes, revocación de permisos y consumo atómico, pero el SQL necesita revisión e instalación antes de utilizarlo.
No incluye verificación telefónica por SMS, identificación civil, comprobación legal del RUT ni detección infalible de nombres falsos.

## Protección adicional: comprobar OTP antes de Storage

Se detectó que el flujo inicial subía los adjuntos antes de comprobar si el código del correo era correcto. Esto podía consumir recursos de Storage aunque después el servidor rechazara el código.

La nueva RPC privada `sefel_quote_email_precheck` valida el código antes de almacenar archivos y registra intentos fallidos. Un código correcto queda ligado a un único UUID de cotización y permite **como máximo tres comprobaciones correctas** para cubrir fallos temporales de red o almacenamiento. Un código errado no llega a invocar Storage. Una vez agotadas las comprobaciones, hay que solicitar un desafío nuevo.

La prevalidación no registra la cotización ni consume el código: el consumo definitivo y la creación siguen ocurriendo atómicamente mediante `sefel_quote_request_verified_once`. En staging se debe probar el límite, el vínculo por UUID, el bloqueo de códigos vencidos y la limpieza de archivos ante fallos del registro.

## Cambio importante: OTP y registro atómicos

La primera implementación consumía el código del correo **antes** de guardar en PostgreSQL. Si un archivo no se almacenaba o fallaba la inserción SQL, el cliente podía perder el código sin recibir un folio.

Se incorporó **sefel_quote_request_verified_once** en `docs/sql/recuperacion_cotizacion_staging.sql`. Esta función realiza la validación y consumo del código, contabiliza la cuota y registra la solicitud con su comprobante **dentro de una misma transacción PostgreSQL**. Si falla la inserción, se revierten también el consumo del OTP y la cuota. El mismo comprobante permite recuperar el folio sin consumir otro código si el guardado ya había terminado correctamente.

No puede activarse `ENABLE_QUOTE_EMAIL_OTP=true` si `ENABLE_QUOTE_RECEIPTS` no está activo: el servidor devuelve un error de configuración para evitar operar sin la transacción completa. Ambos sistemas continúan desactivados en producción.

Se agregaron pruebas SQL de fallo de guardado y reintento con el mismo código. Estas pruebas son con datos sintéticos en PostgreSQL aislado, no sustituyen las pruebas reales con Gmail, Turnstile y Storage.

## Bloqueo detectado en Word DOCX

En la inspección de solo lectura de producción, la restricción archivo_solicitud.tipo_adjunto, la función SQL create_request_v4 y el bucket privado adjuntos aceptaban exclusivamente JPEG, PNG y PDF. No basta con agregar DOCX al navegador.

Para que DOCX funcione en staging hacen falta los tres cambios:
1. Edge Function: validar MIME y estructura del Word (incluido en la rama).
2. PostgreSQL: actualizar restricción y función con docs/sql/activar_adjuntos_docx_staging.sql (solo propuesta, no ejecutada).
3. Storage: permitir application/vnd.openxmlformats-officedocument.wordprocessingml.document en el bucket PRIVADO adjuntos, manteniendo 10 MB por archivo.

Supabase config.toml documenta el bucket para local/staging; para buckets existentes hay que aplicar la actualización en Dashboard o mediante storage.updateBucket. No se debe asumir que el archivo lo modificó en producción.
Referencia: https://supabase.com/docs/reference/javascript/storage-updatebucket
