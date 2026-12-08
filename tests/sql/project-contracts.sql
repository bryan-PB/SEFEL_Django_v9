\set ON_ERROR_STOP on
BEGIN;
DO $fn$ BEGIN
 IF (SELECT count(*) FROM public.proyecto)<>2 THEN RAISE EXCEPTION 'Datos históricos alterados'; END IF;
 BEGIN INSERT INTO public.proyecto(nombre,comuna) VALUES(' PROYECTO  HISTORICO ','Concepción'); RAISE EXCEPTION 'Nombre duplicado aceptado'; EXCEPTION WHEN unique_violation THEN NULL; END;
 UPDATE public.proyecto SET comuna='Caldera' WHERE id='00000000-0000-4000-8000-000000000001';
 UPDATE public.proyecto SET nombre='Proyecto histórico' WHERE id='00000000-0000-4000-8000-000000000001';
 UPDATE public.proyecto SET nombre='Proyecto Caldera' WHERE id='00000000-0000-4000-8000-000000000001';
 BEGIN INSERT INTO public.foto_proyecto(proyecto_id,descripcion) VALUES('00000000-0000-4000-8000-000000000001','avance.jpg'); RAISE EXCEPTION 'Foto duplicada aceptada'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO public.documento_proyecto(proyecto_id,nombre) VALUES('00000000-0000-4000-8000-000000000001',' AVANCE.jpg '); RAISE EXCEPTION 'Duplicado foto/documento aceptado'; EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO public.documento_proyecto(proyecto_id,nombre) VALUES('00000000-0000-4000-8000-000000000002','avance.jpg');
 BEGIN INSERT INTO public.documento_proyecto(proyecto_id,nombre) VALUES('00000000-0000-4000-8000-000000000002','AVANCE.JPG'); RAISE EXCEPTION 'Documento duplicado aceptado'; EXCEPTION WHEN unique_violation THEN NULL; END;
 IF has_function_privilege('anon','public.sefel_no_duplicate_project()','EXECUTE') OR has_function_privilege('authenticated','public.sefel_no_duplicate_project_asset()','EXECUTE') THEN RAISE EXCEPTION 'Trigger expuesto'; END IF;
END $fn$;
ROLLBACK;
