BEGIN;
CREATE OR REPLACE FUNCTION public.list_staff_management_v3(p_search text DEFAULT '',p_limit integer DEFAULT 11,p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid,nombre text,correo text,rol text,activo boolean,creado_en timestamptz,revision boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE needle text:=lower(btrim(left(coalesce(p_search,''),200)));
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Solo administrador' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 SELECT a.id,a.nombre,u.email::text,a.rol,
 (a.activo AND NOT coalesce(g.blocked,false) AND (u.banned_until IS NULL OR u.banned_until<=now())),a.creado_en,
 (g.operation_id IS NOT NULL OR coalesce(g.deletion_pending,false))
 FROM public.administrador a JOIN auth.users u ON u.id=a.id
 LEFT JOIN sefel_private.account_guard g ON g.user_id=a.id
 WHERE position(needle IN lower(coalesce(a.nombre,'')))>0 OR position(needle IN lower(coalesce(u.email,'')))>0
 ORDER BY CASE WHEN a.rol='administrador' THEN 0 ELSE 1 END,lower(a.nombre),a.id
 LIMIT least(51,greatest(1,coalesce(p_limit,11))) OFFSET greatest(0,coalesce(p_offset,0));
END;
$fn$;
REVOKE ALL ON FUNCTION public.list_staff_management_v3(text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_staff_management_v3(text,integer,integer) TO authenticated;
COMMIT;
