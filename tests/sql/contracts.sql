\set ON_ERROR_STOP on

-- Contratos SQL de SEFEL: base de datos descartable, sin datos de producción.
DO $check$
DECLARE
 p1 uuid='11111111-1111-4111-8111-111111111111';
 p2 uuid='22222222-2222-4222-8222-222222222222';
 r1 jsonb;
 r2 jsonb;
 v_name text;
 v_count int;
BEGIN
 r1:=public.create_request_v5(p1,'María Rivera','contacto@ejemplo.test',
  '+56 9 1234 5678',null,null,true,'estructuras','Concepción',
  'Requiere fabricación de estructura de acero para galpón.',false,
  null,null,'[]'::jsonb,null,'normal');
 r2:=public.create_request_v5(p2,'Pedro García','contacto@ejemplo.test',
  '+56 9 8765 4321',null,null,true,'estructuras','San Pedro de la Paz',
  'Necesitamos mantener las estructuras existentes en la planta.',false,
  null,null,'[]'::jsonb,null,'normal');
 IF r1->>'id'<>p1::text OR r2->>'id'<>p2::text THEN RAISE EXCEPTION 'No se crearon cotizaciones'; END IF;
 IF (SELECT count(*) FROM public.cliente WHERE correo='contacto@ejemplo.test')<>1
 THEN RAISE EXCEPTION 'El contacto se duplicó'; END IF;
 SELECT nombre INTO v_name FROM public.cliente WHERE correo='contacto@ejemplo.test';
 IF v_name<>'María Rivera' THEN RAISE EXCEPTION 'El contacto anterior fue sobrescrito'; END IF;
 IF (SELECT contacto_nombre FROM public.solicitud WHERE id=p1)<>'María Rivera'
    OR (SELECT contacto_nombre FROM public.solicitud WHERE id=p2)<>'Pedro García'
    OR (SELECT contacto_telefono FROM public.solicitud WHERE id=p2)<> '+56 9 8765 4321'
 THEN RAISE EXCEPTION 'Instantánea del contacto no conservada'; END IF;
END $check$;

DO $check$
DECLARE
 p uuid='33333333-3333-4333-8333-333333333333';
 mime text='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
BEGIN
 PERFORM public.create_request_v5(p,'Roberto Soto','roberto@ejemplo.test',
  '912345678',null,null,true,'estructuras','Concepción',
  'Necesito fabricar un portón metálico de grandes dimensiones.',false,null,null,
  jsonb_build_array(jsonb_build_object(
    'nombre_original','plano.docx','ruta_storage','solicitudes/33333333/plano.docx',
    'tipo_mime',mime,'tamano_bytes',2048
  )),null,'normal');
 IF (SELECT tipo_mime FROM public.archivo_solicitud WHERE solicitud_id=p)<>mime
 THEN RAISE EXCEPTION 'No se pudo registrar Word DOCX'; END IF;
END $check$;

DO $check$
DECLARE
 challenge uuid='44444444-4444-4444-8444-444444444444';
 challenge2 uuid='55555555-5555-4555-8555-555555555555';
 email_hash text=repeat('a',64);
 ip_hash text=repeat('b',64);
 valid_hash text=repeat('c',64);
 wrong_hash text=repeat('f',64);
 status text;
 count_before int;
BEGIN
 IF NOT public.sefel_quote_email_start(challenge,email_hash,ip_hash,valid_hash)
 THEN RAISE EXCEPTION 'No se creó desafío'; END IF;
 SELECT count(*) INTO count_before FROM public.solicitud_rate;
 status:=public.sefel_quote_email_consume(challenge,email_hash,wrong_hash,'unica-ip-cotizacion');
 IF status<>'invalid' OR (SELECT count(*) FROM public.solicitud_rate)<>count_before
 THEN RAISE EXCEPTION 'Código erróneo consumió cuota'; END IF;
 status:=public.sefel_quote_email_consume(challenge,email_hash,valid_hash,'unica-ip-cotizacion');
 IF status<>'verified' THEN RAISE EXCEPTION 'Código válido no verificado'; END IF;
 IF (SELECT count(*) FROM public.solicitud_rate)<>count_before+1
 THEN RAISE EXCEPTION 'No se registró cuota para código válido'; END IF;
 IF public.sefel_quote_email_consume(challenge,email_hash,valid_hash,'unica-ip-cotizacion')<>'invalid'
 THEN RAISE EXCEPTION 'Código pudo reutilizarse'; END IF;
 IF NOT public.sefel_quote_email_start(challenge2,email_hash,ip_hash,valid_hash)
 THEN RAISE EXCEPTION 'No se creó segundo desafío'; END IF;
 PERFORM public.sefel_quote_email_cancel(challenge2);
 IF (SELECT consumed_at FROM sefel_private.quote_email_challenge WHERE id=challenge2) IS NULL
 THEN RAISE EXCEPTION 'Cancelación eliminó evidencia de tasa de peticiones'; END IF;
END $check$;

DO $check$
DECLARE
 idem uuid='66666666-6666-4666-8666-666666666666';
 secret_hash text=repeat('d',64);
 r1 jsonb;
 r2 jsonb;
 payload jsonb;
BEGIN
 payload:=jsonb_build_object(
  'nombre','Ana González','correo','ana@ejemplo.test','telefono','912345678',
  'empresa_rut',null,'razon_social',null,'acepta_correo',true,
  'servicio','estructuras','comuna','Concepción',
  'descripcion','Necesito una reparación estructural de una nave industrial.',
  'urgente',false,'orden_compra',null,'centro_costo',null,
  'archivos','[]'::jsonb,'admin_email',null,'prioridad','normal'
 );
 r1:=public.sefel_quote_request_once(idem,secret_hash,payload);
 r2:=public.sefel_quote_request_once(idem,secret_hash,payload);
 IF r1->>'id'<>idem::text OR r2->>'folio'<>r1->>'folio' OR
    r2->>'replayed'<>'true'
 THEN RAISE EXCEPTION 'El comprobante no devolvió mismo folio'; END IF;
 IF (SELECT count(*) FROM public.solicitud WHERE id=idem)<>1
 THEN RAISE EXCEPTION 'La solicitud se duplicó'; END IF;
 IF (SELECT count(*) FROM public.notificacion WHERE solicitud_id=idem)<>1
 THEN RAISE EXCEPTION 'La notificación se duplicó'; END IF;
 IF public.sefel_quote_receipt_lookup(idem,secret_hash)->>'folio'<>r1->>'folio'
 THEN RAISE EXCEPTION 'No se recuperó el folio correcto'; END IF;
 IF public.sefel_quote_receipt_lookup(idem,repeat('e',64)) IS NOT NULL
 THEN RAISE EXCEPTION 'Se filtró folio con hash incorrecto'; END IF;
 BEGIN
  PERFORM public.sefel_quote_request_once(idem,repeat('e',64),payload);
  RAISE EXCEPTION 'Aceptó hash diferente';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $check$;

-- Las nuevas funciones con privilegios elevados NO deben ser ejecutables por visitantes.
DO $check$
DECLARE f regprocedure;
BEGIN
 FOREACH f IN ARRAY ARRAY[
  'public.sefel_quote_email_start(uuid,text,text,text)'::regprocedure,
  'public.sefel_quote_email_consume(uuid,text,text,text)'::regprocedure,
  'public.sefel_quote_email_cancel(uuid)'::regprocedure,
  'public.sefel_quote_receipt_lookup(uuid,text)'::regprocedure,
  'public.sefel_quote_request_once(uuid,text,jsonb)'::regprocedure
 ] LOOP
  IF has_function_privilege('anon',f,'EXECUTE')
     OR has_function_privilege('authenticated',f,'EXECUTE')
     OR NOT has_function_privilege('service_role',f,'EXECUTE')
  THEN RAISE EXCEPTION 'Permisos inseguros en función %',f; END IF;
 END LOOP;
END $check$;

DO $check$
DECLARE admin_id uuid='77777777-7777-4777-8777-777777777777';
DECLARE client_id uuid='88888888-8888-4888-8888-888888888888';
DECLARE rows int;
BEGIN
 INSERT INTO auth.users(id,email,raw_user_meta_data)
 VALUES(client_id,'pendiente@ejemplo.test','{"registro_cliente":"true","nombre_cliente":"Cliente Pendiente"}');
 INSERT INTO auth.users(id,email) VALUES(admin_id,'admin@ejemplo.test');
 INSERT INTO public.administrador(id,rol,activo) VALUES(admin_id,'administrador',true);
 PERFORM set_config('sefel.test.uid',admin_id::text,true);
 SELECT count(*) INTO rows FROM public.list_registered_clients_v2('',50,0)
  WHERE correo='pendiente@ejemplo.test' AND confirmado=false;
 IF rows<>1 THEN RAISE EXCEPTION 'No se muestra cuenta pendiente'; END IF;
 PERFORM set_config('sefel.test.uid',client_id::text,true);
 BEGIN
  PERFORM public.list_registered_clients_v2('',50,0);
  RAISE EXCEPTION 'Cliente pudo ver directorio administrativo';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 PERFORM set_config('sefel.test.uid','',true);
END $check$;

SELECT 'SEFEL SQL CONTRACTS OK' AS resultado;
