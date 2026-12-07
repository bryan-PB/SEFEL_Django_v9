\set ON_ERROR_STOP on
DO $test$
DECLARE saved record;
BEGIN
 SELECT id,attempts,prechecks,submission_id INTO saved
 FROM sefel_private.quote_email_challenge
 WHERE id='96000000-0000-4000-8000-000000000001';
 IF NOT FOUND OR saved.attempts<>2 OR saved.prechecks<>0
 OR saved.submission_id IS NOT NULL THEN
  RAISE EXCEPTION 'La migración OTP alteró o perdió un desafío previo';
 END IF;
 IF NOT EXISTS (
  SELECT 1 FROM pg_constraint
  WHERE conrelid='sefel_private.quote_email_challenge'::regclass
    AND conname='sefel_quote_email_prechecks_range'
 ) THEN RAISE EXCEPTION 'Falta restricción OTP en esquema existente'; END IF;
END $test$;
SELECT 'SEFEL OTP LEGACY MIGRATION OK' AS resultado;
