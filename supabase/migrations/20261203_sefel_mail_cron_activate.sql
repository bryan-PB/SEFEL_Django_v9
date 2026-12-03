-- Activa el envío y reintento automático de correos SEFEL cada 5 minutos.
-- La credencial proviene de Vault; no aparece jamás en texto plano en esta migración.
-- Conserva la autorización existente x-internal-secret para el flujo inmediato.
SELECT cron.schedule(
 'sefel-mail-dispatch-every-5-min',
 '2-59/5 * * * *',
 $scheduled$
  SELECT net.http_post(
   url := 'https://jxnzolkwexymmtsypnix.supabase.co/functions/v1/mail-worker',
   headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'x-scheduler-token', (
     SELECT decrypted_secret FROM vault.decrypted_secrets
     WHERE name='sefel_mail_scheduler_v1'
    )
   ),
   body := '{}'::jsonb,
   timeout_milliseconds := 30000
  );
 $scheduled$
);
