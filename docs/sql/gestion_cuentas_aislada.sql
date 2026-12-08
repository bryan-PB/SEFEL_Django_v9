-- Base aislada para gestión de cuentas. No elimina cuentas durante la migración.
BEGIN;
CREATE SCHEMA IF NOT EXISTS sefel_private;
REVOKE ALL ON SCHEMA sefel_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA sefel_private TO service_role;
CREATE TABLE IF NOT EXISTS sefel_private.account_guard(
 user_id uuid PRIMARY KEY,
 blocked boolean NOT NULL DEFAULT true,
 session_after timestamptz NOT NULL DEFAULT clock_timestamp(),
 deletion_pending boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS sefel_private.account_admin_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL,
 target_id uuid NOT NULL,
 target_kind text NOT NULL CHECK(target_kind IN ('operador','cliente')),
 action text NOT NULL CHECK(action IN ('disable','enable','delete')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE sefel_private.account_guard ENABLE ROW LEVEL SECURITY;
ALTER TABLE sefel_private.account_admin_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sefel_private.account_guard,sefel_private.account_admin_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON sefel_private.account_guard TO service_role;
GRANT SELECT,INSERT ON sefel_private.account_admin_audit TO service_role;

-- JWT antiguos no recuperan acceso después de reactivar: la sesión debe ser nueva.
CREATE OR REPLACE FUNCTION public.sefel_account_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
  SELECT 1 FROM auth.users u
  LEFT JOIN sefel_private.account_guard g ON g.user_id=u.id
  WHERE u.id=(SELECT auth.uid())
   AND (u.banned_until IS NULL OR u.banned_until<=now())
   AND (g.user_id IS NULL OR (NOT g.blocked AND EXISTS(
    SELECT 1 FROM auth.sessions s WHERE s.user_id=u.id
      AND s.id::text=(SELECT auth.jwt()->>'session_id')
      AND s.created_at>g.session_after
   )))
 )
$$;
REVOKE ALL ON FUNCTION public.sefel_account_allowed() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_account_allowed() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.sefel_account_allowed() AND EXISTS(SELECT 1 FROM public.administrador WHERE id=(SELECT auth.uid()) AND activo AND rol='administrador')
$$;
CREATE OR REPLACE FUNCTION public.is_operator() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.sefel_account_allowed() AND EXISTS(SELECT 1 FROM public.administrador WHERE id=(SELECT auth.uid()) AND activo AND rol='operador')
$$;
CREATE OR REPLACE FUNCTION public.is_staff() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.sefel_account_allowed() AND EXISTS(SELECT 1 FROM public.administrador WHERE id=(SELECT auth.uid()) AND activo AND rol IN ('administrador','operador','consulta'))
$$;

-- Política restrictiva adicional: las políticas permisivas existentes siguen vigentes.
DROP POLICY IF EXISTS sefel_cuenta_acceso_vigente ON public.cuenta_cliente;
CREATE POLICY sefel_cuenta_acceso_vigente ON public.cuenta_cliente AS RESTRICTIVE
 FOR ALL TO authenticated USING ((SELECT public.sefel_account_allowed()))
 WITH CHECK ((SELECT public.sefel_account_allowed()));

-- Conservar el actor original cuando se elimina su identidad de Auth.
ALTER TABLE public.historial_estado ADD COLUMN IF NOT EXISTS actor_eliminado_id uuid,
 ADD COLUMN IF NOT EXISTS actor_eliminado_nombre text;
ALTER TABLE public.solicitud ADD COLUMN IF NOT EXISTS actualizada_por_eliminado_id uuid,
 ADD COLUMN IF NOT EXISTS actualizada_por_eliminado_nombre text;
CREATE OR REPLACE FUNCTION public.sefel_archive_staff_actor()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.historial_estado SET actor_eliminado_id=OLD.id,actor_eliminado_nombre=OLD.nombre
 WHERE administrador_id=OLD.id;
 UPDATE public.solicitud SET actualizada_por_eliminado_id=OLD.id,actualizada_por_eliminado_nombre=OLD.nombre
 WHERE actualizada_por=OLD.id;
 RETURN OLD;
END
$$;
REVOKE ALL ON FUNCTION public.sefel_archive_staff_actor() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS sefel_archive_staff_actor ON public.administrador;
CREATE TRIGGER sefel_archive_staff_actor BEFORE DELETE ON public.administrador
 FOR EACH ROW EXECUTE FUNCTION public.sefel_archive_staff_actor();
ALTER TABLE public.solicitud DROP CONSTRAINT solicitud_actualizada_por_fkey;
ALTER TABLE public.solicitud ADD CONSTRAINT solicitud_actualizada_por_fkey
 FOREIGN KEY(actualizada_por) REFERENCES public.administrador(id) ON DELETE SET NULL;
ALTER TABLE public.historial_estado DROP CONSTRAINT historial_estado_administrador_id_fkey;
ALTER TABLE public.historial_estado ADD CONSTRAINT historial_estado_administrador_id_fkey
 FOREIGN KEY(administrador_id) REFERENCES public.administrador(id) ON DELETE SET NULL;
ALTER TABLE public.administrador DROP CONSTRAINT administrador_id_fkey;
ALTER TABLE public.administrador ADD CONSTRAINT administrador_id_fkey
 FOREIGN KEY(id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- Uso exclusivo de una Edge Function que verifica el JWT y el actor.
-- No realiza DELETE de Auth: primero bloquea, la Edge deberá usar Auth Admin API.
CREATE OR REPLACE FUNCTION public.sefel_prepare_account_action(p_actor uuid,p_target uuid,p_kind text,p_action text,p_confirmation text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_role text; v_pending boolean; v_email text;
BEGIN
 IF p_actor IS NULL OR p_target IS NULL OR p_actor=p_target
    OR p_kind IS NULL OR p_kind NOT IN ('operador','cliente')
    OR p_action IS NULL OR p_action NOT IN ('disable','enable','delete')
 THEN RAISE EXCEPTION 'Operación no permitida' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.administrador a JOIN auth.users u ON u.id=a.id
  WHERE a.id=p_actor AND a.activo AND a.rol='administrador'
  AND (u.banned_until IS NULL OR u.banned_until<=now())
  AND NOT EXISTS(SELECT 1 FROM sefel_private.account_guard g WHERE g.user_id=a.id AND g.blocked))
 THEN RAISE EXCEPTION 'Solo administrador activo' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_target::text));
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_target)
 THEN RAISE EXCEPTION 'Cuenta no encontrada' USING ERRCODE='P0002'; END IF;
 SELECT email INTO v_email FROM auth.users WHERE id=p_target;
 IF p_action='delete' AND (v_email IS NULL OR v_email='' OR p_confirmation IS DISTINCT FROM v_email)
 THEN RAISE EXCEPTION 'La confirmación debe coincidir con el correo de la cuenta' USING ERRCODE='22023'; END IF;
 SELECT rol INTO v_role FROM public.administrador WHERE id=p_target;
 IF (p_kind='operador' AND v_role IS DISTINCT FROM 'operador')
    OR (p_kind='cliente' AND (v_role IS NOT NULL OR NOT EXISTS(
     SELECT 1 FROM auth.users u WHERE u.id=p_target AND
      (u.raw_user_meta_data->>'registro_cliente'='true' OR EXISTS(SELECT 1 FROM public.cuenta_cliente c WHERE c.user_id=u.id)))))
 THEN RAISE EXCEPTION 'Tipo de cuenta no permitido' USING ERRCODE='42501'; END IF;
 SELECT deletion_pending INTO v_pending FROM sefel_private.account_guard WHERE user_id=p_target;
 IF coalesce(v_pending,false) AND p_action<>'delete'
 THEN RAISE EXCEPTION 'Eliminación pendiente de revisión' USING ERRCODE='55000'; END IF;
 INSERT INTO sefel_private.account_guard(user_id,blocked,session_after,deletion_pending)
 VALUES(p_target,p_action<>'enable',clock_timestamp(),p_action='delete')
 ON CONFLICT(user_id) DO UPDATE SET blocked=excluded.blocked,session_after=excluded.session_after,deletion_pending=excluded.deletion_pending;
 IF p_kind='operador' THEN UPDATE public.administrador SET activo=(p_action='enable') WHERE id=p_target AND rol='operador'; END IF;
 INSERT INTO sefel_private.account_admin_audit(actor_id,target_id,target_kind,action)
 VALUES(p_actor,p_target,p_kind,p_action);
END
$$;
REVOKE ALL ON FUNCTION public.sefel_prepare_account_action(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_prepare_account_action(uuid,uuid,text,text,text) TO service_role;

-- Serializa la preparación, ejecución externa y finalización por cuenta.
ALTER TABLE sefel_private.account_guard ADD COLUMN IF NOT EXISTS operation_id uuid,
 ADD COLUMN IF NOT EXISTS operation_action text;
ALTER TABLE sefel_private.account_admin_audit ADD COLUMN IF NOT EXISTS operation_id uuid,
 ADD COLUMN IF NOT EXISTS outcome text NOT NULL DEFAULT 'prepared';
CREATE OR REPLACE FUNCTION public.sefel_begin_account_action(p_actor uuid,p_target uuid,p_kind text,p_action text,p_confirmation text,p_operation uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operación inválida' USING ERRCODE='22023'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_target::text));
 IF EXISTS(SELECT 1 FROM sefel_private.account_guard WHERE user_id=p_target AND operation_id IS NOT NULL)
 THEN RAISE EXCEPTION 'Otra operación pendiente de revisión' USING ERRCODE='55000'; END IF;
 PERFORM public.sefel_prepare_account_action(p_actor,p_target,p_kind,p_action,p_confirmation);
 -- Si la cuenta posee objetos, la transacción completa se revierte. No borrar archivos.
 IF p_action='delete' AND EXISTS(SELECT 1 FROM storage.objects WHERE owner=p_target OR owner_id=p_target::text)
 THEN RAISE EXCEPTION 'Cuenta con archivos propios; requiere revisión administrativa' USING ERRCODE='55000'; END IF;
 UPDATE sefel_private.account_guard SET operation_id=p_operation,operation_action=p_action,blocked=true WHERE user_id=p_target;
 IF p_kind='operador' THEN UPDATE public.administrador SET activo=false WHERE id=p_target AND rol='operador'; END IF;
 UPDATE sefel_private.account_admin_audit SET operation_id=p_operation
 WHERE id=(SELECT id FROM sefel_private.account_admin_audit WHERE actor_id=p_actor AND target_id=p_target AND operation_id IS NULL ORDER BY created_at DESC,id DESC LIMIT 1);
END;
$fn$;
CREATE OR REPLACE FUNCTION public.sefel_finish_account_action(p_target uuid,p_operation uuid,p_success boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_action text;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_target::text));
 SELECT operation_action INTO v_action FROM sefel_private.account_guard WHERE user_id=p_target AND operation_id=p_operation;
 IF v_action IS NULL OR p_success IS NULL THEN RAISE EXCEPTION 'Operación no encontrada' USING ERRCODE='55000'; END IF;
 IF p_success AND v_action='delete' AND EXISTS(SELECT 1 FROM auth.users WHERE id=p_target)
 THEN RAISE EXCEPTION 'Auth no ha eliminado la cuenta' USING ERRCODE='55000'; END IF;
 UPDATE sefel_private.account_guard SET blocked=NOT(p_success AND v_action='enable'),session_after=clock_timestamp(),
 operation_id=NULL,operation_action=NULL WHERE user_id=p_target;
 IF v_action='enable' AND p_success THEN UPDATE public.administrador SET activo=true WHERE id=p_target AND rol='operador'; END IF;
 UPDATE sefel_private.account_admin_audit SET outcome=CASE WHEN p_success THEN 'completed' ELSE 'failed_blocked' END WHERE operation_id=p_operation AND target_id=p_target;
END;
$fn$;
REVOKE ALL ON FUNCTION public.sefel_begin_account_action(uuid,uuid,text,text,text,uuid),public.sefel_finish_account_action(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_begin_account_action(uuid,uuid,text,text,text,uuid),public.sefel_finish_account_action(uuid,uuid,boolean) TO service_role;
-- La RPC anterior queda interna: impide saltarse la serialización desde Edge.
REVOKE EXECUTE ON FUNCTION public.sefel_prepare_account_action(uuid,uuid,text,text,text) FROM service_role;

-- Revoca el acceso al perfil de personal incluso con un JWT antiguo.
ALTER TABLE public.administrador ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sefel_personal_acceso_vigente ON public.administrador;
CREATE POLICY sefel_personal_acceso_vigente ON public.administrador AS RESTRICTIVE
 FOR SELECT TO authenticated USING ((SELECT public.sefel_account_allowed()));

-- Directorio de cuentas separado de las fichas de cotización. Exclusivo admin.
CREATE OR REPLACE FUNCTION public.list_registered_clients_v3(p_search text DEFAULT '',p_limit integer DEFAULT 51,p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid,nombre text,correo text,registrado_en timestamptz,confirmado boolean,activo boolean,revision boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Solo administrador' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 SELECT u.id,coalesce(c.nombre,nullif(btrim(u.raw_user_meta_data->>'nombre_cliente'),''),'Cliente sin perfil'),
 u.email::text,u.created_at,u.email_confirmed_at IS NOT NULL,
 (NOT coalesce(g.blocked,false) AND (u.banned_until IS NULL OR u.banned_until<=now())),
 (g.operation_id IS NOT NULL OR coalesce(g.deletion_pending,false))
 FROM auth.users u LEFT JOIN public.cuenta_cliente c ON c.user_id=u.id
 LEFT JOIN sefel_private.account_guard g ON g.user_id=u.id
 WHERE (c.user_id IS NOT NULL OR u.raw_user_meta_data->>'registro_cliente'='true')
 AND NOT EXISTS(SELECT 1 FROM public.administrador a WHERE a.id=u.id)
 AND (position(lower(left(coalesce(p_search,''),100)) IN lower(coalesce(c.nombre,u.raw_user_meta_data->>'nombre_cliente','')))>0
 OR position(lower(left(coalesce(p_search,''),100)) IN lower(coalesce(u.email,'')))>0)
 ORDER BY u.created_at DESC,u.id
 LIMIT least(100,greatest(1,coalesce(p_limit,51))) OFFSET greatest(0,coalesce(p_offset,0));
END;
$fn$;
CREATE OR REPLACE FUNCTION public.list_staff_management_v2()
RETURNS TABLE(id uuid,nombre text,correo text,rol text,activo boolean,creado_en timestamptz,revision boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Solo administrador' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT a.id,a.nombre,u.email::text,a.rol,
 (a.activo AND NOT coalesce(g.blocked,false) AND (u.banned_until IS NULL OR u.banned_until<=now())),a.creado_en,
 (g.operation_id IS NOT NULL OR coalesce(g.deletion_pending,false))
 FROM public.administrador a JOIN auth.users u ON u.id=a.id
 LEFT JOIN sefel_private.account_guard g ON g.user_id=a.id ORDER BY a.creado_en,a.id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.list_registered_clients_v3(text,integer,integer),public.list_staff_management_v2() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_registered_clients_v3(text,integer,integer),public.list_staff_management_v2() TO authenticated;

COMMIT;
