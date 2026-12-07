\set ON_ERROR_STOP on
-- Contratos funcionales de directorio administrativo: exclusivamente datos inventados.
-- Este archivo corre en PostgreSQL descartable de CI y no modifica producción.
BEGIN;
INSERT INTO auth.users(id,email,created_at,email_confirmed_at,raw_user_meta_data) VALUES
 ('91000000-0000-4000-8000-000000000001','admin-dir@ejemplo.test','2026-11-30 12:00+00',now(),'{}'),
 ('91000000-0000-4000-8000-000000000002','operator-dir@ejemplo.test','2026-11-30 12:00+00',now(),'{"registro_cliente":true,"nombre_cliente":"Operador Excluido"}'),
 ('91000000-0000-4000-8000-000000000003','confirmada@ejemplo.test','2026-11-30 12:00+00',now(),'{"registro_cliente":true,"nombre_cliente":"Nombre Antiguo"}'),
 ('91000000-0000-4000-8000-000000000004','pendiente@ejemplo.test','2026-12-01 12:00+00',null,'{"registro_cliente":true,"nombre_cliente":"Ana Pendiente"}'),
 ('91000000-0000-4000-8000-000000000005','sin-cuenta@ejemplo.test','2026-12-02 12:00+00',null,'{"nombre_cliente":"No Registrada"}'),
 ('91000000-0000-4000-8000-000000000006','otra-pendiente@ejemplo.test','2026-12-03 12:00+00',null,'{"registro_cliente":true,"nombre_cliente":"Berta Pendiente"}');

INSERT INTO public.administrador(id,rol,activo) VALUES
 ('91000000-0000-4000-8000-000000000001','administrador',true),
 ('91000000-0000-4000-8000-000000000002','operador',true);
INSERT INTO public.cuenta_cliente(user_id,nombre)
 VALUES ('91000000-0000-4000-8000-000000000003','Nombre Verificado');

DO $verify$
BEGIN
 IF has_function_privilege('anon','public.list_registered_clients_v2(text,integer,integer)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.list_registered_clients_v2(text,integer,integer)','EXECUTE')
 THEN RAISE EXCEPTION 'RPC v2 expone directorio o no permite admin autenticado'; END IF;
END $verify$;

SET ROLE authenticated;
SELECT set_config('sefel.test.uid','91000000-0000-4000-8000-000000000001',false);
DO $verify$
DECLARE n integer; row_data record;
BEGIN
 SELECT count(*) INTO n FROM public.list_registered_clients_v2('',50,0);
 IF n<>3 THEN RAISE EXCEPTION 'Directorio mostró % filas, deberían ser 3',n; END IF;
 SELECT * INTO row_data FROM public.list_registered_clients_v2('confirmada@ejemplo.test',10,0);
 IF row_data.nombre<>'Nombre Verificado' OR row_data.confirmado IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Cuenta confirmada no usa perfil/estado correcto'; END IF;
 SELECT * INTO row_data FROM public.list_registered_clients_v2('pendiente@ejemplo.test',10,0);
 IF row_data.nombre<>'Ana Pendiente' OR row_data.confirmado IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Cuenta pendiente no es visible como pendiente'; END IF;
 SELECT count(*) INTO n FROM public.list_registered_clients_v2('operador',50,0);
 IF n<>0 THEN RAISE EXCEPTION 'Operador aparece como cliente registrado'; END IF;
 SELECT count(*) INTO n FROM public.list_registered_clients_v2('sin-cuenta',50,0);
 IF n<>0 THEN RAISE EXCEPTION 'Auth ajeno al registro apareció como cliente'; END IF;
 SELECT count(*) INTO n FROM public.list_registered_clients_v2('PENDIENTE',50,0);
 IF n<>2 THEN RAISE EXCEPTION 'La búsqueda no ignora mayúsculas'; END IF;
 SELECT count(*) INTO n FROM public.list_registered_clients_v2('',1,0);
 IF n<>1 THEN RAISE EXCEPTION 'Página de tamaño 1 incorrecta'; END IF;
 SELECT * INTO row_data FROM public.list_registered_clients_v2('',1,0);
 IF row_data.correo<>'otra-pendiente@ejemplo.test' THEN
 RAISE EXCEPTION 'Página inicial no respeta orden cronológico'; END IF;
 SELECT * INTO row_data FROM public.list_registered_clients_v2('',1,1);
 IF row_data.correo<>'pendiente@ejemplo.test' THEN
 RAISE EXCEPTION 'Segunda página devuelve un registro incorrecto'; END IF;
 SELECT count(*) INTO n FROM public.list_registered_clients_v2('',null,-5);
 IF n<>3 THEN RAISE EXCEPTION 'Los límites nulos o negativos no fueron normalizados'; END IF;
END $verify$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('sefel.test.uid','91000000-0000-4000-8000-000000000002',false);
DO $verify$
DECLARE denied boolean:=false;
BEGIN
 BEGIN
  PERFORM * FROM public.list_registered_clients_v2('',20,0);
 EXCEPTION WHEN SQLSTATE '42501' THEN denied=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Un operador pudo leer datos Auth del directorio'; END IF;
END $verify$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('sefel.test.uid','91000000-0000-4000-8000-000000000004',false);
DO $verify$
DECLARE denied boolean:=false;
BEGIN
 BEGIN
  PERFORM * FROM public.list_registered_clients_v2('',20,0);
 EXCEPTION WHEN SQLSTATE '42501' THEN denied=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Un cliente pudo consultar datos de otros clientes'; END IF;
END $verify$;
RESET ROLE;

SET ROLE anon;
DO $verify$
DECLARE denied boolean:=false;
BEGIN
 BEGIN
  PERFORM * FROM public.list_registered_clients_v2('',20,0);
 EXCEPTION WHEN SQLSTATE '42501' THEN denied=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'El directorio Auth fue accesible sin sesión'; END IF;
END $verify$;
RESET ROLE;

ROLLBACK;
SELECT 'SEFEL DIRECTORIO V2 OK' AS resultado;
