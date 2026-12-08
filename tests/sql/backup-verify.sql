\set ON_ERROR_STOP on
DO $$
BEGIN
 IF (SELECT count(*) FROM public.cliente)<>2 OR
    (SELECT count(*) FROM public.cuenta_cliente)<>2 OR
    (SELECT count(*) FROM public.solicitud)<>2 OR
    (SELECT count(*) FROM public.archivo_solicitud)<>2 OR
    (SELECT count(*) FROM public.historial_estado)<>2 THEN
  RAISE EXCEPTION 'Conteos QA incorrectos';
 END IF;
 IF (SELECT count(*) FROM public.solicitud s JOIN public.cliente c ON c.id=s.cliente_id
 JOIN auth.users u ON u.email=c.correo JOIN public.cuenta_cliente cc ON cc.user_id=u.id
 JOIN public.archivo_solicitud a ON a.solicitud_id=s.id
 JOIN public.historial_estado h ON h.solicitud_id=s.id
 JOIN public.administrador ad ON ad.id=h.administrador_id
 WHERE h.estado_nuevo=s.estado AND ad.activo AND s.contacto_correo=c.correo)<>2 THEN
  RAISE EXCEPTION 'Relaciones o instantáneas inconsistentes';
 END IF;
 IF (SELECT count(DISTINCT ruta_storage) FROM public.archivo_solicitud)<>2 THEN
  RAISE EXCEPTION 'Rutas repetidas';
 END IF;
 IF (SELECT count(DISTINCT folio) FROM public.solicitud)<>2 THEN RAISE EXCEPTION 'Folios duplicados'; END IF;
END $$;
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('sefel.test.uid','10000000-0000-4000-8000-000000000003',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.solicitud)<>2 OR (SELECT count(*) FROM public.archivo_solicitud)<>2 OR (SELECT count(*) FROM public.historial_estado)<>2 THEN RAISE EXCEPTION 'Lectura administrativa denegada'; END IF;
END $$;
SELECT set_config('sefel.test.uid','10000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.cuenta_cliente)<>1 OR (SELECT count(*) FROM public.solicitud)<>0 OR (SELECT count(*) FROM public.archivo_solicitud)<>0 THEN RAISE EXCEPTION 'Aislamiento de cliente incorrecto'; END IF;
END $$;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.solicitud)<>0 OR (SELECT count(*) FROM public.archivo_solicitud)<>0 THEN RAISE EXCEPTION 'Datos expuestos a anónimo'; END IF;
END $$;
ROLLBACK;
SELECT 'PASS: 2 clientes, 2 cuentas cliente, 2 solicitudes, 2 metadatos de adjuntos, 2 historiales; relaciones, folios, lectura autorizada y aislamiento correctos' AS resultado;
