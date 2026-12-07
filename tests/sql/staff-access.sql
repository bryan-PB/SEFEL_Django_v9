\set ON_ERROR_STOP on
-- Ensayo de revocación con PostgreSQL 16 sintético. No requiere conexión real a Supabase.
-- Reproduce las comprobaciones actuales de public.is_admin/operator/staff,
-- change_request_status y las políticas SELECT de solicitudes/adjuntos.
CREATE OR REPLACE FUNCTION public.is_operator()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
 AS $fn$SELECT EXISTS (
 SELECT 1 FROM public.administrador
 WHERE id=(SELECT auth.uid()) AND activo AND rol='operador'
)$fn$;

CREATE OR REPLACE FUNCTION public.is_staff()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
 AS $fn$SELECT EXISTS (
 SELECT 1 FROM public.administrador
 WHERE id=(SELECT auth.uid()) AND activo AND rol IN ('administrador','operador','consulta')
)$fn$;

ALTER TABLE public.solicitud
 ADD COLUMN IF NOT EXISTS actualizada_por uuid,
 ADD COLUMN IF NOT EXISTS actualizado_en timestamptz;

CREATE OR REPLACE FUNCTION public.change_request_status(request_id uuid,new_status text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
 AS $fn$
BEGIN
 IF NOT (public.is_admin() OR public.is_operator())
 THEN RAISE EXCEPTION 'Acceso denegado' USING ERRCODE='42501'; END IF;
 IF new_status NOT IN ('nueva','en_evaluacion','cotizada','cerrada')
 THEN RAISE EXCEPTION 'Estado inválido' USING ERRCODE='22023'; END IF;
 UPDATE public.solicitud SET estado=new_status,actualizada_por=auth.uid(),
 actualizado_en=now() WHERE id=request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud inexistente' USING ERRCODE='P0002'; END IF;
END;
$fn$;

-- Las funciones comparten las mismas reglas de negocio que la BD real.
REVOKE EXECUTE ON FUNCTION public.change_request_status(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.change_request_status(uuid,text) TO authenticated;

ALTER TABLE public.solicitud ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cliente ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archivo_solicitud ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.administrador ENABLE ROW LEVEL SECURITY;

CREATE POLICY solicitud_ver ON public.solicitud FOR SELECT TO authenticated
 USING (public.is_staff());
CREATE POLICY cliente_ver ON public.cliente FOR SELECT TO authenticated
 USING (public.is_staff());
CREATE POLICY archivos_ver ON public.archivo_solicitud FOR SELECT TO authenticated
 USING (public.is_staff());
CREATE POLICY personal_ver ON public.administrador FOR SELECT TO authenticated
 USING (public.is_admin() OR id=(SELECT auth.uid()));

CREATE SCHEMA storage;
CREATE TABLE storage.objects(id uuid PRIMARY KEY, bucket_id text NOT NULL,name text NOT NULL);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY storage_intranet_lectura ON storage.objects FOR SELECT TO authenticated
 USING (bucket_id='adjuntos' AND public.is_staff());
GRANT USAGE ON SCHEMA storage TO authenticated;
GRANT SELECT ON storage.objects TO authenticated;
GRANT SELECT ON public.solicitud, public.cliente, public.archivo_solicitud,public.administrador TO authenticated;

INSERT INTO storage.objects(id,bucket_id,name) VALUES
('a0000000-0000-4000-8000-000000000001','adjuntos','test-solicitud/plano.pdf');

INSERT INTO auth.users(id,email) VALUES
('a0000000-0000-4000-8000-000000000011','operador@example.test'),
('a0000000-0000-4000-8000-000000000012','consulta@example.test'),
('a0000000-0000-4000-8000-000000000013','cliente@example.test'),
('a0000000-0000-4000-8000-000000000014','administrador@example.test');

INSERT INTO public.administrador(id,activo,rol) VALUES
('a0000000-0000-4000-8000-000000000011',true,'operador'),
('a0000000-0000-4000-8000-000000000012',true,'consulta'),
('a0000000-0000-4000-8000-000000000014',true,'administrador');

SET ROLE authenticated;
SELECT set_config('sefel.test.uid','a0000000-0000-4000-8000-000000000011',false);
DO $test$
BEGIN
 IF NOT public.is_staff() OR NOT public.is_operator() OR public.is_admin()
 THEN RAISE EXCEPTION 'Roles de operador activo incorrectos'; END IF;
 IF (SELECT count(*) FROM public.solicitud)=0
   OR (SELECT count(*) FROM public.cliente)=0
   OR (SELECT count(*) FROM public.archivo_solicitud)=0
   OR (SELECT count(*) FROM storage.objects WHERE bucket_id='adjuntos')<>1
 THEN RAISE EXCEPTION 'Operador activo no puede consultar solicitudes y adjuntos'; END IF;
 PERFORM public.change_request_status('11111111-1111-4111-8111-111111111111','en_evaluacion');
END $test$;
RESET ROLE;

-- El token de sesión aún contiene el mismo user_id, pero la tabla ha cambiado.
UPDATE public.administrador SET activo=false
 WHERE id='a0000000-0000-4000-8000-000000000011';
SET ROLE authenticated;
SELECT set_config('sefel.test.uid','a0000000-0000-4000-8000-000000000011',false);
DO $test$
DECLARE denied boolean:=false;
BEGIN
 IF public.is_staff() OR public.is_operator()
 THEN RAISE EXCEPTION 'Operador desactivado todavía tiene rol válido'; END IF;
 IF (SELECT count(*) FROM public.solicitud)<>0
   OR (SELECT count(*) FROM public.cliente)<>0
   OR (SELECT count(*) FROM public.archivo_solicitud)<>0
   OR (SELECT count(*) FROM storage.objects WHERE bucket_id='adjuntos')<>0
 THEN RAISE EXCEPTION 'Operador desactivado todavía puede leer datos'; END IF;
 BEGIN
  PERFORM public.change_request_status('11111111-1111-4111-8111-111111111111','cotizada');
 EXCEPTION WHEN SQLSTATE '42501' THEN denied=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Operador desactivado pudo editar solicitud'; END IF;
END $test$;
RESET ROLE;

-- Un rol de consulta lee los registros, pero no cambia estados.
SET ROLE authenticated;
SELECT set_config('sefel.test.uid','a0000000-0000-4000-8000-000000000012',false);
DO $test$
DECLARE denied boolean:=false;
BEGIN
 IF NOT public.is_staff() OR public.is_operator() OR public.is_admin()
 THEN RAISE EXCEPTION 'Rol consulta no respeta permisos'; END IF;
 IF (SELECT count(*) FROM public.solicitud)=0
 THEN RAISE EXCEPTION 'Consulta debería ser solo lectura'; END IF;
 BEGIN
  PERFORM public.change_request_status('11111111-1111-4111-8111-111111111111','cotizada');
 EXCEPTION WHEN SQLSTATE '42501' THEN denied=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Consulta pudo cambiar el estado'; END IF;
END $test$;
RESET ROLE;

-- Un cliente con cuenta NO puede leer la intranet ni operar cambios.
SET ROLE authenticated;
SELECT set_config('sefel.test.uid','a0000000-0000-4000-8000-000000000013',false);
DO $test$
DECLARE denied boolean:=false;
BEGIN
 IF public.is_staff() OR public.is_operator() OR public.is_admin()
 THEN RAISE EXCEPTION 'Cliente obtuvo permisos de personal'; END IF;
 IF (SELECT count(*) FROM public.solicitud)<>0
   OR (SELECT count(*) FROM storage.objects WHERE bucket_id='adjuntos')<>0
 THEN RAISE EXCEPTION 'Cliente ve solicitudes o documentos privados'; END IF;
 BEGIN
  PERFORM public.change_request_status('11111111-1111-4111-8111-111111111111','cerrada');
 EXCEPTION WHEN SQLSTATE '42501' THEN denied=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Cliente pudo cambiar estado'; END IF;
END $test$;
RESET ROLE;

-- Administrador activo y luego desactivado, con el mismo identificador de sesión.
SET ROLE authenticated;
SELECT set_config('sefel.test.uid','a0000000-0000-4000-8000-000000000014',false);
DO $test$
BEGIN
 IF NOT public.is_staff() OR NOT public.is_admin()
 THEN RAISE EXCEPTION 'Administrador activo no obtiene permiso'; END IF;
 PERFORM public.change_request_status('11111111-1111-4111-8111-111111111111','cotizada');
END $test$;
RESET ROLE;
UPDATE public.administrador SET activo=false
 WHERE id='a0000000-0000-4000-8000-000000000014';
SET ROLE authenticated;
SELECT set_config('sefel.test.uid','a0000000-0000-4000-8000-000000000014',false);
DO $test$
BEGIN
 IF public.is_admin() OR public.is_staff()
 THEN RAISE EXCEPTION 'Administrador desactivado todavía tiene permiso'; END IF;
 IF (SELECT count(*) FROM public.solicitud)<>0
 THEN RAISE EXCEPTION 'Administrador desactivado puede leer'; END IF;
END $test$;
RESET ROLE;

-- Reactivación recupera permisos únicamente tras cambiar activo en la base.
UPDATE public.administrador SET activo=true
 WHERE id='a0000000-0000-4000-8000-000000000011';
SET ROLE authenticated;
SELECT set_config('sefel.test.uid','a0000000-0000-4000-8000-000000000011',false);
DO $test$
BEGIN
 IF NOT public.is_staff() OR NOT public.is_operator()
 THEN RAISE EXCEPTION 'Operador reactivado no recupera rol'; END IF;
 IF (SELECT count(*) FROM public.solicitud)=0
 THEN RAISE EXCEPTION 'Operador reactivado no puede consultar'; END IF;
END $test$;
RESET ROLE;

SELECT 'SEFEL REVOCACION DE ROLES OK' AS resultado;
