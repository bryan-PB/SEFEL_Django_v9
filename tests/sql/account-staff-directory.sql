\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email) SELECT gen_random_uuid(),'qa-operador-'||lpad(i::text,2,'0')||'@example.test' FROM generate_series(1,25) i;
INSERT INTO public.administrador(id,nombre,rol,activo)
 SELECT id,'Operador QA '||split_part(split_part(email,'@',1),'-',3),'operador',true FROM auth.users WHERE email LIKE 'qa-operador-%';
SET LOCAL ROLE authenticated;
SELECT set_config('test.uid','00000000-0000-4000-8000-000000000001',true);
DO $fn$ BEGIN
 IF (SELECT count(*) FROM public.list_staff_management_v3())<>11 THEN RAISE EXCEPTION 'Límite incorrecto'; END IF;
 IF (SELECT count(*) FROM public.list_staff_management_v3('',11,20))<>7 THEN RAISE EXCEPTION 'Paginación incorrecta'; END IF;
 IF (SELECT count(*) FROM public.list_staff_management_v3('QA-OPERADOR-07@EXAMPLE.TEST'))<>1 THEN RAISE EXCEPTION 'Búsqueda por correo incorrecta'; END IF;
 IF (SELECT count(*) FROM public.list_staff_management_v3('operador qa 12'))<>1 THEN RAISE EXCEPTION 'Búsqueda por nombre incorrecta'; END IF;
 IF EXISTS(SELECT id FROM public.list_staff_management_v3('',10,0) INTERSECT SELECT id FROM public.list_staff_management_v3('',10,10)) THEN RAISE EXCEPTION 'Páginas repetidas'; END IF;
END $fn$;
SELECT set_config('test.uid','00000000-0000-4000-8000-000000000002',true);
DO $fn$ BEGIN
 BEGIN PERFORM public.list_staff_management_v3(); RAISE EXCEPTION 'Operador autorizado'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $fn$;
SELECT set_config('test.uid','00000000-0000-4000-8000-000000000003',true);
DO $fn$ BEGIN
 BEGIN PERFORM public.list_staff_management_v3(); RAISE EXCEPTION 'Cliente autorizado'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $fn$;
RESET ROLE;
DO $fn$ BEGIN
 IF has_function_privilege('anon','public.list_staff_management_v3(text,integer,integer)','EXECUTE') THEN RAISE EXCEPTION 'Anon autorizado'; END IF;
END $fn$;
ROLLBACK;
