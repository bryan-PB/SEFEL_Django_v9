\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF has_table_privilege('service_role','auth.users','SELECT') OR has_table_privilege('service_role','auth.sessions','SELECT') THEN RAISE EXCEPTION 'Fixture no reproduce permisos reales de Auth'; END IF;
 IF has_function_privilege('authenticated','public.sefel_prepare_account_action(uuid,uuid,text,text,text)','EXECUTE') OR has_function_privilege('anon','public.sefel_prepare_account_action(uuid,uuid,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'RPC expuesta'; END IF;
 IF has_table_privilege('authenticated','sefel_private.account_admin_audit','SELECT') THEN RAISE EXCEPTION 'Auditoría expuesta'; END IF;
END $$;
-- Prueba interna de preparación ejecutada como propietario.
DO $$ BEGIN
 BEGIN
  PERFORM public.sefel_prepare_account_action('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','cliente','delete');
  RAISE EXCEPTION 'Operador autorizado por error';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.sefel_prepare_account_action('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','operador','delete');
  RAISE EXCEPTION 'Autoeliminación permitida';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.sefel_prepare_account_action('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','cliente','disable');
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('test.uid','00000000-0000-4000-8000-000000000003',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000003',true);
DO $$ BEGIN
 IF public.sefel_account_allowed() OR EXISTS(SELECT 1 FROM public.cuenta_cliente) THEN RAISE EXCEPTION 'Cliente bloqueado con acceso'; END IF;
END $$;
RESET ROLE;
-- Prueba interna de preparación ejecutada como propietario.
SELECT public.sefel_prepare_account_action('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','cliente','enable');
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF public.sefel_account_allowed() THEN RAISE EXCEPTION 'Sesión antigua reactivada'; END IF; END $$;
RESET ROLE;
INSERT INTO auth.sessions VALUES('10000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003',clock_timestamp()+interval '1 second');
SET LOCAL ROLE authenticated;
SELECT set_config('test.session','10000000-0000-4000-8000-000000000004',true);
DO $$ BEGIN IF NOT public.sefel_account_allowed() OR NOT EXISTS(SELECT 1 FROM public.cuenta_cliente) THEN RAISE EXCEPTION 'Sesión nueva bloqueada'; END IF; END $$;
RESET ROLE;
-- Prueba interna de preparación ejecutada como propietario.
DO $$ DECLARE v text; BEGIN
 FOREACH v IN ARRAY ARRAY[NULL::text,'','otro@example.test','operador@example.tes'] LOOP
  BEGIN
   PERFORM public.sefel_prepare_account_action('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','operador','delete',v);
   RAISE EXCEPTION 'Confirmación incorrecta aceptada';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
END $$;
SELECT public.sefel_prepare_account_action('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','operador','delete','operador@example.test');
DO $$ BEGIN
 BEGIN
  PERFORM public.sefel_prepare_account_action('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','operador','enable');
  RAISE EXCEPTION 'Eliminación pendiente reactivada';
 EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
END $$;
RESET ROLE;
-- Simular únicamente el efecto FK de Auth Admin deleteUser, en DB efímera.
SET LOCAL ROLE supabase_auth_admin;
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000000002';
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.administrador WHERE id='00000000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'Perfil sin borrar'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.solicitud WHERE actualizada_por IS NULL AND actualizada_por_eliminado_id='00000000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'Cotización perdida'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.historial_estado WHERE administrador_id IS NULL AND actor_eliminado_nombre='Operador') THEN RAISE EXCEPTION 'Historial perdido'; END IF;
 IF (SELECT count(*) FROM sefel_private.account_admin_audit)<>3 THEN RAISE EXCEPTION 'Auditoría incorrecta'; END IF;
END $$;

SET LOCAL ROLE service_role;
SELECT public.sefel_begin_account_action('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004','cliente','disable',NULL,'40000000-0000-4000-8000-000000000001');
DO $fn$ BEGIN
 BEGIN
  PERFORM public.sefel_begin_account_action('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004','cliente','enable',NULL,'40000000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'Operaciones concurrentes permitidas';
 EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
END $fn$;
SELECT public.sefel_finish_account_action('00000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000001',true);
RESET ROLE;
DO $fn$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM sefel_private.account_admin_audit WHERE operation_id='40000000-0000-4000-8000-000000000001' AND outcome='completed') THEN RAISE EXCEPTION 'Resultado no auditado'; END IF;
END $fn$;
INSERT INTO storage.objects VALUES('50000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004',NULL);
SET LOCAL ROLE service_role;
DO $fn$ BEGIN
 BEGIN
  PERFORM public.sefel_begin_account_action('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004','cliente','delete','otra@example.test','40000000-0000-4000-8000-000000000003');
  RAISE EXCEPTION 'Eliminación de propietario permitida';
 EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
END $fn$;
RESET ROLE;
DO $fn$ BEGIN
 IF EXISTS(SELECT 1 FROM sefel_private.account_guard WHERE user_id='00000000-0000-4000-8000-000000000004' AND deletion_pending) THEN RAISE EXCEPTION 'Preparación no revertida'; END IF;
 IF has_function_privilege('authenticated','public.sefel_begin_account_action(uuid,uuid,text,text,text,uuid)','EXECUTE') OR has_function_privilege('service_role','public.sefel_prepare_account_action(uuid,uuid,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Bypass de serialización'; END IF;
END $fn$;

SET LOCAL ROLE authenticated;
SELECT set_config('test.uid','00000000-0000-4000-8000-000000000001',true);
DO $fn$ BEGIN
 IF (SELECT count(*) FROM public.list_registered_clients_v3())<>2 THEN RAISE EXCEPTION 'Directorio incorrecto'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.list_registered_clients_v3('otra@example.test') WHERE NOT activo) THEN RAISE EXCEPTION 'Estado no mostrado'; END IF;
 IF (SELECT count(*) FROM public.list_staff_management_v2())<>1 THEN RAISE EXCEPTION 'Personal incorrecto'; END IF;
END $fn$;
SELECT set_config('test.uid','00000000-0000-4000-8000-000000000003',true);
DO $fn$ BEGIN
 BEGIN PERFORM public.list_registered_clients_v3(); RAISE EXCEPTION 'Cliente pudo consultar directorio'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.list_staff_management_v2(); RAISE EXCEPTION 'Cliente pudo consultar personal'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $fn$;
RESET ROLE;
ROLLBACK;
