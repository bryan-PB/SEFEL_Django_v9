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
 EXCEPTION
  WHEN not_null_violation OR foreign_key_violation OR check_violation OR invalid_parameter_value THEN NULL;
  WHEN raise_exception THEN
   IF SQLERRM <> 'Solicitud inválida' THEN RAISE; END IF;
 END;
 IF public.sefel_quote_receipt_lookup('11111111-1111-4111-8111-111111111111',repeat('b',64)) IS NOT NULL THEN RAISE EXCEPTION 'Recibo sin solicitud'; END IF;
END $$;
RESET ROLE;

-- La función v4 inserta cliente y solicitud ANTES de validar cada adjunto.
-- Forzar un fallo tardío comprueba rollback real de todos los efectos.
SET ROLE service_role;
DO $$
DECLARE v_id uuid:='22222222-2222-4222-8222-222222222222';
BEGIN
 BEGIN
  PERFORM public.sefel_quote_request_once(v_id,repeat('c',64),
   '{"nombre":"Daniel Prueba","correo":"rollback@ejemplo.test","telefono":"912345678","empresa_rut":null,"razon_social":null,"acepta_correo":true,"servicio":"estructuras","comuna":"Concepción","descripcion":"Solicitud de prueba de reversión de adjuntos.","urgente":false,"orden_compra":null,"centro_costo":null,"archivos":[{"nombre_original":"invalido.pdf","ruta_storage":"solicitudes/22222222-2222-4222-8222-222222222222/invalido.pdf","tipo_mime":"application/pdf","tamano_bytes":0}],"admin_email":null,"prioridad":"normal"}'::jsonb);
  RAISE EXCEPTION 'Aceptó adjunto inválido';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'Adjunto inválido' THEN RAISE; END IF;
 END;
 IF public.sefel_quote_receipt_lookup(v_id,repeat('c',64)) IS NOT NULL THEN
  RAISE EXCEPTION 'Quedó un recibo después de un fallo de adjunto';
 END IF;
END $$;
RESET ROLE;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.solicitud WHERE id='22222222-2222-4222-8222-222222222222')
 OR EXISTS(SELECT 1 FROM public.cliente WHERE correo='rollback@ejemplo.test')
 OR EXISTS(SELECT 1 FROM public.notificacion WHERE solicitud_id='22222222-2222-4222-8222-222222222222')
 OR EXISTS(SELECT 1 FROM public.archivo_solicitud WHERE solicitud_id='22222222-2222-4222-8222-222222222222')
 THEN RAISE EXCEPTION 'La transacción dejó datos parciales'; END IF;
END $$;
