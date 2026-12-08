\set ON_ERROR_STOP on
BEGIN;
-- Datos ficticios, sin envío de correos.
SET LOCAL ROLE service_role;
DO $$
DECLARE a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
DECLARE b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
DECLARE c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
BEGIN
 PERFORM public.create_request_v5(a,'Ana Primera','snapshot@example.test','912345678','12345678-5','Empresa Inicial',true,'estructuras','Concepción','Primera solicitud para estructura metálica.',false,null,null,'[]',null,'normal');
 PERFORM public.create_request_v5(b,'Ana Segunda','snapshot@example.test','923456789','12345678-5','Empresa Actualizada',true,'estructuras','Concepción','Segunda solicitud para estructura metálica.',false,null,null,'[]',null,'normal');
 PERFORM public.create_request_v5(c,'Ana Tercera','snapshot@example.test','934567890',null,null,true,'estructuras','Concepción','Tercera solicitud para estructura metálica.',false,null,null,'[]',null,'normal');
END $$;
RESET ROLE;
DO $$
DECLARE a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
DECLARE b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
DECLARE c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.solicitud WHERE id=a AND contacto_nombre='Ana Primera' AND contacto_telefono='912345678' AND empresa_razon_social_enviada='Empresa Inicial' AND contacto_origen='original') THEN RAISE EXCEPTION 'Primer contacto alterado'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.solicitud WHERE id=b AND contacto_nombre='Ana Segunda' AND empresa_razon_social_enviada='Empresa Actualizada') THEN RAISE EXCEPTION 'Segundo contacto incorrecto'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.solicitud WHERE id=c AND contacto_nombre='Ana Tercera' AND empresa_rut_enviada IS NULL AND empresa_razon_social_enviada IS NULL) THEN RAISE EXCEPTION 'Particular incorrecto'; END IF;
 IF (SELECT count(DISTINCT cliente_id) FROM public.solicitud WHERE id IN(a,b,c))<>1 THEN RAISE EXCEPTION 'Cliente duplicado'; END IF;
 IF EXISTS(SELECT 1 FROM public.solicitud WHERE contacto_origen IS NULL) THEN RAISE EXCEPTION 'Falta procedencia del contacto'; END IF;
 BEGIN
  UPDATE public.solicitud SET contacto_nombre='Otro nombre' WHERE id=a;
  RAISE EXCEPTION 'Modificación histórica permitida';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 UPDATE public.solicitud SET estado='en_evaluacion' WHERE id=a;
 IF NOT EXISTS(SELECT 1 FROM public.solicitud WHERE id=a AND estado='en_evaluacion') THEN RAISE EXCEPTION 'Cambio de estado bloqueado'; END IF;
END $$;
ROLLBACK;
