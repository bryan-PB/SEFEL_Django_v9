-- Limpieza exclusiva de desafíos OTP, no modifica solicitudes ni notificaciones.
CREATE INDEX IF NOT EXISTS sefel_quote_otp_created_idx ON sefel_private.quote_email_challenge(created_at);
SELECT cron.schedule('sefel-quote-otp-cleanup-daily','17 4 * * *',$job$DELETE FROM sefel_private.quote_email_challenge WHERE created_at < now() - interval '24 hours';$job$);
