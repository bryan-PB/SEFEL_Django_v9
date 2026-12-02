-- Roles para el panel de SEFEL. No se modifican usuarios ni cotizaciones existentes.
BEGIN;
ALTER TABLE public.administrador DROP CONSTRAINT IF EXISTS administrador_rol_check;
ALTER TABLE public.administrador ADD CONSTRAINT administrador_rol_check CHECK (rol IN ('administrador','operador','consulta'));
CREATE OR REPLACE FUNCTION public.is_operator() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$SELECT EXISTS(SELECT 1 FROM public.administrador WHERE id=(SELECT auth.uid()) AND activo AND rol='operador')$$;
CREATE OR REPLACE FUNCTION public.is_staff() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$SELECT EXISTS(SELECT 1 FROM public.administrador WHERE id=(SELECT auth.uid()) AND activo AND rol IN ('administrador','operador','consulta'))$$;
DROP POLICY IF EXISTS personal_ver ON public.administrador;
CREATE POLICY personal_ver ON public.administrador FOR SELECT TO authenticated
USING ((SELECT public.is_admin()) OR id=(SELECT auth.uid()));
-- No se conceden UPDATE directos a operadores. La RPC restringe los campos.
CREATE OR REPLACE FUNCTION public.change_request_status(request_id uuid,new_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
 IF NOT (public.is_admin() OR public.is_operator()) THEN RAISE EXCEPTION 'Acceso denegado' USING ERRCODE='42501'; END IF;
 IF new_status NOT IN ('nueva','en_evaluacion','cotizada','cerrada') THEN RAISE EXCEPTION 'Estado inválido' USING ERRCODE='22023'; END IF;
 UPDATE public.solicitud SET estado=new_status,actualizada_por=auth.uid(),actualizado_en=now() WHERE id=request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud inexistente' USING ERRCODE='P0002'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.is_operator() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_operator() TO authenticated;
REVOKE ALL ON FUNCTION public.change_request_status(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.change_request_status(uuid,text) TO authenticated;
COMMIT;