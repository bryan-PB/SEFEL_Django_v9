\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE service_role;
DO $$
DECLARE q uuid:='12345678-1234-4234-8234-123456789012';
DECLARE r jsonb;
BEGIN
 r:=public.create_request_v5(q,'Cliente Ejemplo','word@ejemplo.test','912345678',null,null,true,'estructuras','Concepción','Solicito cotización para revisar estructura.',false,null,null,jsonb_build_array(jsonb_build_object('nombre_original','informe.docx','ruta_storage','solicitudes/'||q||'/11111111-1111-4111-8111-111111111111.docx','tipo_mime','application/vnd.openxmlformats-officedocument.wordprocessingml.document','tamano_bytes',100)),null,'normal');
 IF r->>'folio' IS NULL THEN RAISE EXCEPTION 'DOCX no genera folio'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.archivo_solicitud WHERE solicitud_id='12345678-1234-4234-8234-123456789012' AND tipo_mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document')<>1 THEN RAISE EXCEPTION 'DOCX no registrado'; END IF;
 IF has_function_privilege('anon','public.create_request_v4(uuid,text,text,text,text,text,boolean,text,text,text,boolean,text,text,jsonb,text)','EXECUTE') OR has_function_privilege('authenticated','public.create_request_v4(uuid,text,text,text,text,text,boolean,text,text,text,boolean,text,text,jsonb,text)','EXECUTE') THEN RAISE EXCEPTION 'v4 pública'; END IF;
END $$;
ROLLBACK;
