# SEFEL — Recuperación de folios e integridad histórica

**Estado: preparado en PR #25, sin desplegar, sin ejecutar migraciones ni cambiar datos reales.**

## 1. Doble envío y conexión interrumpida

El frontend genera un UUID y una prueba aleatoria de 256 bits al comenzar una cotización y los conserva para reintentos del mismo formulario. Cuando se activa la función de recuperación en staging mediante **ENABLE_QUOTE_RECEIPTS=true** y en el frontend mediante **quoteReceiptRecovery: true**, la Edge Function calcula un HMAC secreto de:
- identificador UUID
- clave aleatoria de esa cotización
- datos del formulario
- nombre, tamaño y tipo de cada archivo adjunto

La función privada **sefel_quote_receipt_lookup** solo devuelve un folio si coinciden UUID y HMAC. Nunca es suficiente un folio o UUID visible para otra persona.

La función SQL **sefel_quote_request_once** protege concurrencia con advisory lock y escribe el recibo en la misma transacción que la cotización. Una llamada repetida con la misma clave devuelve el folio original sin crear otra solicitud ni repetir las notificaciones. Si el segundo envío había subido archivos propios, la Edge Function intenta eliminarlos cuando detecta un resultado repetido.

**Limitaciones:** un usuario que cierra o actualiza la página pierde la clave efímera y deberá consultar a SEFEL. Si cambia los datos tras el primer intento, la prueba del nuevo contenido no coincide y no debe recuperarse el comprobante antiguo. Se necesita prueba real en staging, especialmente concurrente.

Archivos:
- docs/sql/recuperacion_cotizacion_staging.sql (**SQL solo propuesto, no ejecutado**)
- frontend_estatico/app.js, static/sefel/js/app.js
- frontend_estatico/config.js (quoteReceiptRecovery: false)
- supabase/functions/submit-request/index.ts (ENABLE_QUOTE_RECEIPTS debe ser true)
- tests/quote-recovery.test.mjs

## 1.1 Recuperación y OTP en una transacción

Se corrigió un riesgo en el flujo anterior: el código del correo se consumía antes del guardado. Ahora la RPC privada `sefel_quote_request_verified_once` registra un intento OTP **y** crea la cotización en la misma transacción. Si falla el guardado, PostgreSQL revierte el consumo y la cuota. La repetición con un recibo válido devuelve el folio anterior.

La nueva ruta solo estará disponible con `ENABLE_QUOTE_EMAIL_OTP=true` y `ENABLE_QUOTE_RECEIPTS=true` simultáneamente, después de desplegar y probar las RPC en staging.

## 2. Identidad original por solicitud

Se confirmó mediante inspección del código SQL productivo que **create_request_v4** realizaba `ON CONFLICT(correo) DO UPDATE SET nombre, telefono, empresa_id`. Un nuevo visitante podía actualizar la ficha compartida `cliente` y hacer que antiguas solicitudes presentaran datos de contacto posteriores.

La propuesta añade en `public.solicitud`:
- contacto_nombre
- contacto_correo
- contacto_telefono
- empresa_rut_enviada
- empresa_razon_social_enviada

La función **create_request_v4** conserva estos valores de la nueva cotización y deja de sobrescribir los datos comunes de clientes/empresas cuando vuelve a aparecer el mismo correo o RUT. El panel administrativo y Gmail mail-worker utilizan los datos de cada solicitud por encima de los datos comunes.

**No se puede reconstruir automáticamente una versión histórica que ya haya sido sobrescrita.** La migración realiza un backfill con los datos que están disponibles hoy, sin presentarlos como datos originales garantizados.

Archivos:
- docs/sql/activar_adjuntos_docx_staging.sql (**SQL solo propuesto, no ejecutado**)
- frontend_estatico/app.js, static/sefel/js/app.js
- supabase/functions/mail-worker/index.ts
- tests/solicitud-contacto-snapshot.test.mjs

## 3. Despliegue coordinado

No activar estas funciones en producción sin entorno de staging. La base actual no dispone de una rama Supabase de pruebas.

Orden de instalación en staging:
1. Copia aislada de esquema y datos de prueba.
2. Revisar y aplicar las propuestas SQL para DOCX/instantáneas, recuperación y verificación de correo.
3. Verificar restricciones, RLS, EXECUTE solo a service_role para RPC privadas y políticas Storage.
4. Desplegar Edge Functions y mail-worker actualizados.
5. Configurar los flags del servidor y del frontend coordinadamente; comprobar que no se envían correos reales de clientes.
6. Ejecutar pruebas con dos cotizaciones del mismo correo y distintos nombres, reintento de envío, respuestas HTTP perdidas, dos envíos simultáneos, cambio de campos tras primer envío, OTP vencido y adjuntos Word.
7. Revisar rollbacks y copias de seguridad; habilitar el tráfico real solo después de aprobar todas las pruebas.

**No existe garantía de idempotencia completa en la versión publicada actual.** El nuevo código y SQL todavía no han sido integrados ni desplegados.
