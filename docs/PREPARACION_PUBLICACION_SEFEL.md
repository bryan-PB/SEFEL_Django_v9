# SEFEL — Preparación de versión para pruebas manuales

**Fecha:** 7 de diciembre de 2026  
**Rama:** `fix/validacion-cotizaciones-20261207` — PR #25 (borrador)

## Objetivo

Permitir que el propietario pruebe el sitio cuando se publique la versión corregida, evitando mostrar funciones que todavía no son compatibles con el Supabase actualmente publicado. **Este documento no confirma que el PR se haya desplegado ni autoriza automáticamente su fusión.**

## Funciones que deben permanecer desactivadas en el primer despliegue

La interfaz ofrece JPG, PNG y PDF. Word estará disponible después de aplicar las tres actualizaciones requeridas (restricción SQL, función de creación y bucket privado).

| Lugar | Bandera | Valor inicial | Dependencia para habilitar |
| --- | --- | --- | --- |
| Frontend Netlify / Pages / Django | `allowQuoteDocx` | `false` | MIME y restricciones Word activos en Edge, PostgreSQL y Storage |
| Edge submit-request | `ENABLE_QUOTE_DOCX` | No definida/`false` | Misma actualización Word en Storage y SQL |
| Frontend | `quoteEmailVerification` | `false` | OTP probado con Gmail/Turnstile y tablas privadas |
| Edge submit-request | `ENABLE_QUOTE_EMAIL_OTP` | No definida/`false` | RPCs OTP y recuperación instaladas conjuntamente |
| Frontend | `quoteReceiptRecovery` | `false` | RPCs de comprobantes y función Edge de recuperación |
| Edge submit-request | `ENABLE_QUOTE_RECEIPTS` | No definida/`false` | RPC de creación idempotente |
| Edge mail-worker | `ENABLE_QUOTE_CONTACT_SNAPSHOTS` | No definida/`false` | Columnas de instantánea de contacto en public.solicitud |

**Importante:** no activar Word ni el código OTP solamente en el navegador. El servidor y la base deben estar listos primero.

## Errores corregidos para la publicación

1. El selector de adjuntos no anuncia Word si la base publicada todavía lo rechaza, y el servidor Edge realiza la misma comprobación.
2. El trabajador de correos no consulta `solicitud.contacto_nombre` mientras esa columna no exista; una vez aplicada la migración podrá usar la instantánea del formulario.
3. La página de error 404 se genera con prefijos diferentes para Netlify (raíz `/`) y GitHub Pages (`/SEFEL_Django_v9/`). El script modifica **solo la copia de Netlify**, no los archivos fuente de Pages.
4. Los tests ejecutan `scripts/build_public.sh` y revisan el artefacto público real; no se comprueba únicamente el código fuente.
5. Los códigos OTP, los comprobantes de folios y el listado ampliado de clientes continúan preparados para una fase posterior y no se habilitan por accidente.

## Clientes registrados

La página nueva consulta primero `list_registered_clients_v2` y, si todavía no existe, utiliza la RPC antigua `list_registered_clients`. La función antigua solo presenta clientes con perfil `cuenta_cliente`.

En la comprobación de solo lectura del 7 de diciembre: **5 usuarios Auth marcados como clientes, 0 perfiles en cuenta_cliente**. Por eso el listado puede seguir vacío hasta que se revise y despliegue `docs/sql/listado_clientes_v2_por_revisar.sql`. No se deben convertir visitantes que solo cotizan en cuentas registradas.

## Secuencia sugerida

**Paso 1:** crear una copia de respaldo y revisar que todas las comprobaciones de CI estén en verde.

**Paso 2:** revisar el diff de PR #25. No aplicar todavía las propuestas SQL de OTP, DOCX ni recuperación de folios sin su ensayo integrado.

**Paso 3:** publicar de forma coordinada los cambios compatibles con los valores iniciales de las banderas. Si se despliegan Edge Functions nuevas, dejar sus banderas deshabilitadas.

**Paso 4:** el propietario prueba la página publicada: cotización sin adjuntos, con JPG/PNG/PDF, validaciones, navegación 404, invitaciones y sesiones de operadores ya existentes. Estas pruebas pueden generar datos reales; usar registros con nombres de prueba identificables y borrarlos tras verificar.

**Paso 5:** instalar y probar por separado las migraciones adicionales, con controles de acceso y mecanismo de rollback, antes de activar Word, OTP y las funciones que requieren nuevas columnas SQL.

## Plan de reversión

- Para Word, OTP, comprobantes e instantáneas, desactivar primero las banderas correspondientes.
- En caso de problemas de interfaz, volver al despliegue anterior en Netlify/GitHub Pages.
- No revertir columnas ni borrar datos de cotizaciones automáticamente; revisar cualquier migración ya ejecutada y conservar la información válida de clientes.
- No eliminar cuentas de Auth por fallos de invitación.

**Estado actual:** PR en desarrollo, sin publicación en producción; el propietario realizará las pruebas manuales cuando esté disponible una versión corregida.
