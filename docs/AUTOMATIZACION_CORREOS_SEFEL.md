# Envío automático de correos SEFEL

## Arquitectura y límites

Supabase Cron (pg_cron) ejecuta cada cinco minutos una llamada HTTPS por pg_net a la Edge Function `mail-worker`. Esta función mantiene el mecanismo ya existente de envío inmediato mediante `x-internal-secret`. Para llamadas programadas acepta `x-scheduler-token`, generado aleatoriamente dentro de Supabase Vault; **solo** `service_role` puede validarlo con `public.sefel_verify_mail_scheduler(text)`. Nunca copiar el token al repositorio, al navegador ni a GitHub Actions.

La cola ya existente `public.notificacion` se procesa usando `claim_notifications`, que bloquea filas con `FOR UPDATE SKIP LOCKED`. Procesa solo `pendiente` vencida o `procesando` atascada más de diez minutos, no mensajes `enviada`. Los errores se reprograman con backoff y máximo 5 intentos. **Entrega al menos una vez**: si Gmail acepta el mensaje pero la ejecución falla antes de registrar `enviada`, puede ocurrir un reenvío, como ocurre con colas externas sin idempotencia exacta.

## Instalación: orden importa

1. Aplicar `20261203_sefel_mail_cron_prepare.sql`: instala `pg_cron`, `pg_net`, crea secreto Vault y RPC protegida.
2. Desplegar `supabase/functions/mail-worker/index.ts` con su misma configuración existente `verify_jwt=false` (el endpoint verifica cabeceras y secretos internamente).
3. Aplicar `20261203_sefel_mail_cron_activate.sql`: activa cron. No modificar otras variables de Edge Functions.

## Verificación segura

```sql
select jobid,jobname,schedule,active
from cron.job where jobname='sefel-mail-dispatch-every-5-min';

select
 has_function_privilege('anon','public.sefel_verify_mail_scheduler(text)','EXECUTE') as anon_puede,
 has_function_privilege('authenticated','public.sefel_verify_mail_scheduler(text)','EXECUTE') as operador_puede,
 has_function_privilege('service_role','public.sefel_verify_mail_scheduler(text)','EXECUTE') as servicio_puede;

select tipo,estado,intentos,enviada_en is not null as registrada_enviada
from public.notificacion
where solicitud_id=(select id from public.solicitud where folio=5);
```

Para ejecutar el worker **una sola vez** sin conocer el secreto, copiar la expresión `net.http_post` de la migración de activación en un `SELECT` SQL. Revisar que cambie únicamente la notificación pendiente, sin alterar la solicitud ni re-enviar la confirmación.

## Desactivar si hiciera falta

`select cron.unschedule('sefel-mail-dispatch-every-5-min');`

Este comando deja de programar envíos futuros, no borra ni modifica solicitudes ni elimina correos ya enviados. No revocar `MAIL_DISPATCH_SECRET` porque lo usa el envío inmediato del formulario.

## Notas de operación

- No ejecutar la misma alerta manualmente después de constatar que se envió.
- Cron depende de que Supabase se encuentre operativo y no garantiza la hora exacta de cada llamada; no se requiere Netlify ni GitHub Actions.
- La función `mail-worker` sigue usando credenciales Gmail OAuth que ya están configuradas en Supabase.
- No exponer secretos en consola, capturas, logs ni correos.
