\set ON_ERROR_STOP on
DO $$
BEGIN
 IF has_table_privilege('anon','sefel_private.quote_email_challenge','SELECT')
 OR has_table_privilege('authenticated','sefel_private.quote_email_challenge','SELECT')
 OR NOT has_table_privilege('service_role','sefel_private.quote_email_challenge','UPDATE')
 THEN RAISE EXCEPTION 'Permisos OTP incorrectos'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND (p.proname LIKE 'sefel_quote_email_%' OR p.proname='sefel_quote_request_verified_once')
 AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR p.prosecdef))
 THEN RAISE EXCEPTION 'RPC OTP expuesta'; END IF;
END $$;
BEGIN;
SET LOCAL ROLE service_role;
DO $$
DECLARE cid uuid:='33333333-3333-4333-8333-333333333333';
DECLARE qid uuid:='44444444-4444-4444-8444-444444444444';
DECLARE mail text:=repeat('a',64);
DECLARE ip text:=repeat('b',64);
DECLARE code text:=repeat('c',64);
DECLARE rate text:=repeat('d',64);
DECLARE proof text:=repeat('e',64);
DECLARE payload jsonb:='{"nombre":"Carolina Soto","correo":"otp@ejemplo.test","telefono":"912345678","empresa_rut":null,"razon_social":null,"acepta_correo":true,"servicio":"estructuras","comuna":"Concepción","descripcion":"Necesito inspección y mantención de una estructura de acero existente.","urgente":false,"orden_compra":null,"centro_costo":null,"archivos":[],"admin_email":null,"prioridad":"normal"}';
DECLARE r jsonb;
BEGIN
 IF public.sefel_quote_email_start(cid,mail,ip,NULL) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Aceptó código nulo'; END IF;
 IF public.sefel_quote_email_start(cid,mail,ip,code) IS DISTINCT FROM true THEN RAISE EXCEPTION 'No inicia OTP'; END IF;
 IF public.sefel_quote_email_precheck(cid,mail,repeat('0',64),qid) IS DISTINCT FROM 'invalid' THEN RAISE EXCEPTION 'Aceptó código incorrecto'; END IF;
 IF public.sefel_quote_email_precheck(cid,mail,NULL,qid) IS DISTINCT FROM 'invalid' THEN RAISE EXCEPTION 'Aceptó código nulo'; END IF;
 IF public.sefel_quote_email_precheck(cid,mail,code,qid) IS DISTINCT FROM 'valid' THEN RAISE EXCEPTION 'No valida código correcto'; END IF;
 IF public.sefel_quote_email_precheck(cid,mail,code,'55555555-5555-4555-8555-555555555555') IS DISTINCT FROM 'invalid' THEN RAISE EXCEPTION 'Código reutilizado en otro UUID'; END IF;
 BEGIN
  PERFORM public.sefel_quote_request_verified_once(qid,proof,payload||'{"archivos":[{"tipo_mime":"application/pdf","tamano_bytes":0}]}'::jsonb,cid,mail,code,rate);
  RAISE EXCEPTION 'Aceptó adjunto inválido';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'Adjunto inválido' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM sefel_private.quote_email_challenge WHERE id=cid AND consumed_at IS NOT NULL) THEN RAISE EXCEPTION 'Consumió código pese a fallo'; END IF;
 r:=public.sefel_quote_request_verified_once(qid,proof,payload,cid,mail,code,rate);
 IF r->>'folio' IS NULL OR r->>'replayed' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'No registra cotización'; END IF;
 IF public.sefel_quote_request_verified_once(qid,proof,payload,cid,mail,code,rate)->>'replayed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'No recupera folio'; END IF;
 IF NOT EXISTS(SELECT 1 FROM sefel_private.quote_email_challenge WHERE id=cid AND consumed_at IS NOT NULL) THEN RAISE EXCEPTION 'Código no consumido'; END IF;
 IF public.sefel_quote_email_precheck(cid,mail,code,qid) IS DISTINCT FROM 'invalid' THEN RAISE EXCEPTION 'Código consumido reutilizable'; END IF;
END $$;
RESET ROLE;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.solicitud WHERE id='44444444-4444-4444-8444-444444444444')<>1
 OR (SELECT count(*) FROM public.notificacion WHERE solicitud_id='44444444-4444-4444-8444-444444444444')<>1
 THEN RAISE EXCEPTION 'Registro duplicado'; END IF;
END $$;
ROLLBACK;
BEGIN;
SET LOCAL ROLE service_role;
DO $$
DECLARE c uuid:='66666666-6666-4666-8666-666666666666';
DECLARE m text:=repeat('1',64);
DECLARE i text:=repeat('2',64);
DECLARE h text:=repeat('3',64);
DECLARE q uuid:='77777777-7777-4777-8777-777777777777';
BEGIN
 IF NOT public.sefel_quote_email_start(c,m,i,h) THEN RAISE EXCEPTION 'Inicio falló'; END IF;
 FOR n IN 1..5 LOOP
  IF public.sefel_quote_email_precheck(c,m,repeat('0',64),q)<>'invalid' THEN RAISE EXCEPTION 'Aceptó intento incorrecto'; END IF;
 END LOOP;
 IF public.sefel_quote_email_precheck(c,m,h,q)<>'invalid' THEN RAISE EXCEPTION 'No bloqueó cinco intentos'; END IF;
 IF NOT public.sefel_quote_email_start('66666666-6666-4666-8666-666666666667',m,i,h) OR NOT public.sefel_quote_email_start('66666666-6666-4666-8666-666666666668',m,i,h) THEN RAISE EXCEPTION 'Límite prematuro'; END IF;
 IF public.sefel_quote_email_start('66666666-6666-4666-8666-666666666669',m,i,h) THEN RAISE EXCEPTION 'Excedió límite de 3 códigos'; END IF;
 UPDATE sefel_private.quote_email_challenge SET expires_at=now()-interval '1 second' WHERE id='66666666-6666-4666-8666-666666666667';
 IF public.sefel_quote_email_precheck('66666666-6666-4666-8666-666666666667',m,h,q)<>'invalid' THEN RAISE EXCEPTION 'Aceptó código vencido'; END IF;
 FOR n IN 1..3 LOOP
  IF public.sefel_quote_email_precheck('66666666-6666-4666-8666-666666666668',m,h,q)<>'valid' THEN RAISE EXCEPTION 'Reintento válido rechazado'; END IF;
 END LOOP;
 IF public.sefel_quote_email_precheck('66666666-6666-4666-8666-666666666668',m,h,q)<>'invalid' THEN RAISE EXCEPTION 'Excedió tres prechecks'; END IF;
END $$;
ROLLBACK;
