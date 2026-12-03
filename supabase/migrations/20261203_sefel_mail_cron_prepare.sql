-- Programador seguro de correo para SEFEL: preparación, SIN iniciar cron todavía.
-- Nunca introducir tokens en scripts, GitHub o logs; se generan dentro de Vault.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $create_scheduler_secret$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM vault.secrets WHERE name='sefel_mail_scheduler_v1'
 ) THEN
  PERFORM vault.create_secret(
    encode(extensions.gen_random_bytes(32),'hex'),
    'sefel_mail_scheduler_v1',
    'Autenticación interna pg_cron -> Edge Function mail-worker de SEFEL'
  );
 END IF;
END;
$create_scheduler_secret$;

-- Solo la Edge Function con service_role puede validar la credencial enviada por cron.
CREATE OR REPLACE FUNCTION public.sefel_verify_mail_scheduler(p_token text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=''
AS $verify$
 SELECT CASE WHEN p_token ~ '^[a-f0-9]{64}$' THEN EXISTS(
  SELECT 1 FROM vault.decrypted_secrets d
  WHERE d.name='sefel_mail_scheduler_v1' AND d.decrypted_secret=p_token
 ) ELSE FALSE END;
$verify$;

REVOKE ALL ON FUNCTION public.sefel_verify_mail_scheduler(text)
 FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_verify_mail_scheduler(text) TO service_role;
