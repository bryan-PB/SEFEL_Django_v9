\set ON_ERROR_STOP on
DO $$
BEGIN
 IF has_function_privilege('anon','public.sefel_quote_request_once(uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.sefel_quote_request_once(uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('anon','public.sefel_quote_receipt_lookup(uuid,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.sefel_quote_receipt_lookup(uuid,text)','EXECUTE')
 OR has_schema_privilege('authenticated','sefel_private','USAGE')
 OR NOT has_function_privilege('service_role','public.sefel_quote_request_once(uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Permisos incorrectos'; END IF;
END $$;
SET ROLE service_role;
DO $$
DECLARE v_id uuid:='99999999-9999-4999-8999-999999999999';
DECLARE v_original jsonb;
BEGIN
 v_original=public.sefel_quote_receipt_lookup(v_id,repeat('f',64));
 IF v_original IS NULL OR v_original->>'folio' IS NULL THEN RAISE EXCEPTION 'Recibo ausente'; END IF;
 IF public.sefel_quote_receipt_lookup(v_id,repeat('e',64)) IS NOT NULL THEN RAISE EXCEPTION 'Recibo revelado'; END IF;
 BEGIN
  PERFORM public.sefel_quote_request_once(v_id,repeat('e',64),'{}'::jsonb);
  RAISE EXCEPTION 'Aceptó prueba incorrecta';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.sefel_quote_request_once(v_id,NULL,'{}'::jsonb);
  RAISE EXCEPTION 'Aceptó prueba nula';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.sefel_quote_request_once('11111111-1111-4111-8111-111111111111',repeat('b',64),'{}'::jsonb);
  RAISE EXCEPTION 'Aceptó datos incompletos';
 EXCEPTION WHEN not_null_violation OR foreign_key_violation OR check_violation OR invalid_parameter_value THEN NULL; END;
 IF public.sefel_quote_receipt_lookup('11111111-1111-4111-8111-111111111111',repeat('b',64)) IS NOT NULL THEN RAISE EXCEPTION 'Recibo sin solicitud'; END IF;
END $$;
RESET ROLE;
