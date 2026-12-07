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
    'nombre_original','plano.docx','ruta_storage','solicitudes/33333333-3333-4333-8333-333333333333/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.docx',
    'tipo_mime',mime,'tamano_bytes',2048
  )),null,'normal');
 IF (SELECT tipo_mime FROM public.archivo_solicitud WHERE solicitud_id=p)<>mime
 THEN RAISE EXCEPTION 'No se pudo registrar Word DOCX'; END IF;
END $check$;

-- Una cotización nunca puede registrar un archivo bajo el UUID de otra.
DO $check$
DECLARE
 quote_id uuid='9abc0000-0000-4000-8000-000000000001';
 other_id uuid='9abc0000-0000-4000-8000-000000000002';
 invalid_path text;
 denied boolean=false;
BEGIN
 invalid_path='solicitudes/'||other_id::text||
  '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf';
 BEGIN
  PERFORM public.create_request_v5(
   quote_id,'María Torres','maria@ejemplo.test','912345678',
   null,null,true,'estructuras','Concepción',
   'Necesitamos fabricar piezas metálicas para una instalación.',false,
   null,null,jsonb_build_array(jsonb_build_object(
    'nombre_original','informe.pdf',
    'ruta_storage',invalid_path,
    'tipo_mime','application/pdf',
    'tamano_bytes',1024
   )),null,'normal'
  );
 EXCEPTION WHEN OTHERS THEN denied=true;
 END;
 IF NOT denied THEN
  RAISE EXCEPTION 'SQL permitió adjunto asociado al UUID de otra solicitud';
 END IF;
 IF EXISTS(SELECT 1 FROM public.solicitud WHERE id=quote_id)
 THEN RAISE EXCEPTION 'Quedó solicitud parcial tras rechazar adjunto'; END IF;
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
 status:=public.sefel_quote_email_consume(challenge,email_hash,wrong_hash,repeat('9',64));
 IF status<>'invalid' OR (SELECT count(*) FROM public.solicitud_rate)<>count_before
 THEN RAISE EXCEPTION 'Código erróneo consumió cuota'; END IF;
 status:=public.sefel_quote_email_consume(challenge,email_hash,valid_hash,repeat('9',64));
 IF status<>'verified' THEN RAISE EXCEPTION 'Código válido no verificado'; END IF;
 IF (SELECT count(*) FROM public.solicitud_rate)<>count_before+1
 THEN RAISE EXCEPTION 'No se registró cuota para código válido'; END IF;
 IF public.sefel_quote_email_consume(challenge,email_hash,valid_hash,repeat('9',64))<>'invalid'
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
  'public.sefel_quote_email_precheck(uuid,text,text,uuid)'::regprocedure,
  'public.sefel_quote_email_consume(uuid,text,text,text)'::regprocedure,
  'public.sefel_quote_email_cancel(uuid)'::regprocedure,
  'public.sefel_quote_receipt_lookup(uuid,text)'::regprocedure,
  'public.sefel_quote_request_once(uuid,text,jsonb)'::regprocedure,
  'public.sefel_quote_request_verified_once(uuid,text,jsonb,uuid,text,text,text)'::regprocedure
 ] LOOP
  IF has_function_privilege('anon',f,'EXECUTE')
     OR has_function_privilege('authenticated',f,'EXECUTE')
     OR NOT has_function_privilege('service_role',f,'EXECUTE')
  THEN RAISE EXCEPTION 'Permisos inseguros en función %',f; END IF;
 END LOOP;
END $check$;

DO $check$
DECLARE admin_id uuid='77777777-7777-4777-8777-777777777777';
client_id uuid='88888888-8888-4888-8888-888888888888';
rows int;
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


-- Prevalidación del correo: rechaza errores antes de Storage,
-- registra intentos falsos y limita cuántas veces se puede usar un código válido.
DO $check$
DECLARE
 challenge uuid='a0101010-1010-4010-8010-101010101010';
 quote_id uuid='b0101010-1010-4010-8010-101010101010';
 other_quote uuid='c0101010-1010-4010-8010-101010101010';
 email_hash text=repeat('7',64);
 code_hash text=repeat('8',64);
 ip_hash text=repeat('6',64);
 other_hash text=repeat('9',64);
 v_count int;
BEGIN
 IF NOT public.sefel_quote_email_start(challenge,email_hash,ip_hash,code_hash)
 THEN RAISE EXCEPTION 'No se creó desafío de prevalidación'; END IF;
 IF public.sefel_quote_email_precheck(challenge,email_hash,other_hash,quote_id)<>'invalid'
 THEN RAISE EXCEPTION 'Código incorrecto fue aceptado'; END IF;
 SELECT attempts INTO v_count FROM sefel_private.quote_email_challenge WHERE id=challenge;
 IF v_count<>1 THEN RAISE EXCEPTION 'No se registró intento de código incorrecto'; END IF;
 IF public.sefel_quote_email_precheck(challenge,email_hash,code_hash,quote_id)<>'valid'
 THEN RAISE EXCEPTION 'Código correcto rechazado'; END IF;
 IF public.sefel_quote_email_precheck(challenge,email_hash,code_hash,other_quote)<>'invalid'
 THEN RAISE EXCEPTION 'El mismo código se vinculó a otra cotización'; END IF;
 IF public.sefel_quote_email_precheck(challenge,email_hash,code_hash,quote_id)<>'valid'
   OR public.sefel_quote_email_precheck(challenge,email_hash,code_hash,quote_id)<>'valid'
 THEN RAISE EXCEPTION 'Reintentos acotados fueron rechazados'; END IF;
 IF public.sefel_quote_email_precheck(challenge,email_hash,code_hash,quote_id)<>'invalid'
 THEN RAISE EXCEPTION 'El desafío permite más de 3 subidas válidas'; END IF;
 IF (SELECT submission_id FROM sefel_private.quote_email_challenge WHERE id=challenge)<>quote_id
  OR (SELECT prechecks FROM sefel_private.quote_email_challenge WHERE id=challenge)<>3
 THEN RAISE EXCEPTION 'No se guardó vínculo y límite de prechecks'; END IF;
END $check$;

-- Un usuario no puede saltarse la prevalidación ni compartir el código
-- entre UUID diferentes para crear cotizaciones o acumular adjuntos.
DO $check$
DECLARE
 challenge uuid='d0101010-1010-4010-8010-101010101010';
 quote_a uuid='e0101010-1010-4010-8010-101010101010';
 quote_b uuid='f0101010-1010-4010-8010-101010101010';
 email_hash text=repeat('a',64);
 code_hash text=repeat('b',64);
 rate_hash text=repeat('c',64);
 ip_hash text=repeat('d',64);
 receipt_hash text=repeat('e',64);
 payload jsonb;
 res jsonb;
BEGIN
 IF NOT public.sefel_quote_email_start(challenge,email_hash,ip_hash,code_hash)
 THEN RAISE EXCEPTION 'No se creó el desafío de comprobación previa'; END IF;
 payload:=jsonb_build_object(
  'nombre','Julia Rivera','correo','julia@example.test','telefono','912345678',
  'empresa_rut',null,'razon_social',null,'acepta_correo',true,
  'servicio','estructuras','comuna','Concepción',
  'descripcion','Requiero mantenimiento preventivo de una estructura industrial.',
  'urgente',false,'orden_compra',null,'centro_costo',null,
  'archivos','[]'::jsonb,'admin_email',null,'prioridad','normal'
 );
 res:=public.sefel_quote_request_verified_once(
  quote_a,receipt_hash,payload,challenge,email_hash,code_hash,rate_hash
 );
 IF res->>'verification_status'<>'invalid'
 THEN RAISE EXCEPTION 'La operación ignoró la prevalidación'; END IF;
 IF public.sefel_quote_email_precheck(challenge,email_hash,code_hash,quote_a)<>'valid'
 THEN RAISE EXCEPTION 'Código correcto no pasó prevalidación'; END IF;
 res:=public.sefel_quote_request_verified_once(
  quote_b,receipt_hash,payload,challenge,email_hash,code_hash,rate_hash
 );
 IF res->>'verification_status'<>'invalid'
 THEN RAISE EXCEPTION 'El mismo código pudo usarse con otro UUID'; END IF;
 IF EXISTS (SELECT 1 FROM public.solicitud WHERE id IN (quote_a,quote_b))
 THEN RAISE EXCEPTION 'Se registró una cotización no autorizada'; END IF;
 IF (SELECT consumed_at FROM sefel_private.quote_email_challenge WHERE id=challenge) IS NOT NULL
 THEN RAISE EXCEPTION 'La denegación consumió el código'; END IF;
END $check$;

-- Verificación atómica: falla la creación del registro y se revierte
-- también el consumo del OTP y el contador de envíos.
DO $check$
DECLARE
 challenge uuid='aaaa1111-2222-4222-8222-333333333333';
 quote_id uuid='bbbb1111-2222-4222-8222-333333333333';
 email_hash text=repeat('1',64);
 code_hash text=repeat('2',64);
 ip_hash text=repeat('3',64);
 rate_hash text=repeat('4',64);
 receipt_hash text=repeat('5',64);
 payload jsonb;
 result jsonb;
 rate_before int;
 failed boolean=false;
BEGIN
 IF NOT public.sefel_quote_email_start(challenge,email_hash,ip_hash,code_hash)
 THEN RAISE EXCEPTION 'No se creó desafío de prueba'; END IF;
 IF public.sefel_quote_email_precheck(challenge,email_hash,code_hash,quote_id)<>'valid'
 THEN RAISE EXCEPTION 'El OTP correcto no pasó validación previa'; END IF;
 SELECT count(*) INTO rate_before FROM public.solicitud_rate;
 payload:=jsonb_build_object(
  'nombre','Francisca Vergara','correo','francisca@ejemplo.test','telefono','912345678',
  'empresa_rut',null,'razon_social',null,'acepta_correo',true,
  'servicio','servicio_inexistente','comuna','Concepción',
  'descripcion','Instalación de una estructura de soporte para equipos industriales.',
  'urgente',false,'orden_compra',null,'centro_costo',null,
  'archivos','[]'::jsonb,'admin_email',null,'prioridad','normal'
 );
 BEGIN
  PERFORM public.sefel_quote_request_verified_once(
   quote_id,receipt_hash,payload,challenge,email_hash,code_hash,rate_hash
  );
 EXCEPTION WHEN OTHERS THEN failed=true;
 END;
 IF NOT failed THEN RAISE EXCEPTION 'El servidor aceptó servicio inexistente'; END IF;
 IF (SELECT consumed_at FROM sefel_private.quote_email_challenge WHERE id=challenge) IS NOT NULL
  OR (SELECT attempts FROM sefel_private.quote_email_challenge WHERE id=challenge)<>0
 THEN RAISE EXCEPTION 'OTP fue consumido aunque la cotización falló'; END IF;
 IF (SELECT count(*) FROM public.solicitud_rate)<>rate_before
 THEN RAISE EXCEPTION 'Se contabilizó solicitud que nunca se creó'; END IF;
 IF EXISTS (SELECT 1 FROM sefel_private.quote_receipt WHERE id=quote_id)
 THEN RAISE EXCEPTION 'Quedó comprobante sin solicitud registrada'; END IF;

 payload:=jsonb_set(payload,'{servicio}','"estructuras"'::jsonb);
 result:=public.sefel_quote_request_verified_once(
  quote_id,receipt_hash,payload,challenge,email_hash,code_hash,rate_hash
 );
 IF result->>'id'<>quote_id::text OR result->>'folio' IS NULL
 THEN RAISE EXCEPTION 'No permitió reintentar tras fallo de base de datos'; END IF;
 IF (SELECT consumed_at FROM sefel_private.quote_email_challenge WHERE id=challenge) IS NULL
 THEN RAISE EXCEPTION 'No consumió OTP al guardar correctamente'; END IF;
 IF (SELECT count(*) FROM public.solicitud_rate)<>rate_before+1
 THEN RAISE EXCEPTION 'Cuota no corresponde a un único envío exitoso'; END IF;
 result:=public.sefel_quote_request_verified_once(
  quote_id,receipt_hash,payload,challenge,email_hash,code_hash,rate_hash
 );
 IF result->>'replayed'<>'true'
 THEN RAISE EXCEPTION 'La segunda petición no recuperó el folio'; END IF;
 IF (SELECT count(*) FROM public.solicitud WHERE id=quote_id)<>1
 THEN RAISE EXCEPTION 'Cotización duplicada tras confirmar OTP'; END IF;
END $check$;

SELECT 'SEFEL SQL CONTRACTS OK' AS resultado;
