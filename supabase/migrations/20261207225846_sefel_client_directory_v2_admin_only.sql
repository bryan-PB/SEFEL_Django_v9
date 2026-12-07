-- Migración aplicada en sefel-web el 2026-12-07 22:58:46 UTC.
-- Versión real Supabase: 20261207225846, nombre sefel_client_directory_v2_admin_only.
-- Solo agrega lectura administrativa. Nunca modifica usuarios, sesiones ni cotizaciones.
-- Reversión optativa: docs/sql/rollback_directorio_clientes_v2.sql.
BEGIN;
CREATE OR REPLACE FUNCTION public.list_registered_clients_v2(
 p_search text DEFAULT '',
 p_limit integer DEFAULT 50,
 p_offset integer DEFAULT 0
)
RETURNS TABLE(nombre text,correo text,registrado_en timestamptz,confirmado boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_search text := lower(left(btrim(coalesce(p_search,'')),100));
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
  RAISE EXCEPTION 'Solo el administrador puede consultar cuentas de clientes.' USING ERRCODE='42501';
 END IF;
 RETURN QUERY
  SELECT
   coalesce(nullif(btrim(c.nombre),''),nullif(btrim(u.raw_user_meta_data->>'nombre_cliente'),''),'Nombre pendiente')::text,
   u.email::text,u.created_at,u.email_confirmed_at IS NOT NULL
  FROM auth.users u
  LEFT JOIN public.cuenta_cliente c ON c.user_id=u.id
  WHERE (c.user_id IS NOT NULL OR u.raw_user_meta_data->>'registro_cliente'='true')
    AND NOT EXISTS (SELECT 1 FROM public.administrador a WHERE a.id=u.id)
    AND (v_search='' OR
         position(v_search IN lower(coalesce(c.nombre,u.raw_user_meta_data->>'nombre_cliente',''))) > 0 OR
         position(v_search IN lower(coalesce(u.email,''))) > 0)
  ORDER BY u.created_at DESC,u.id DESC
  LIMIT least(greatest(coalesce(p_limit,50),1),100)
  OFFSET least(greatest(coalesce(p_offset,0),0),100000);
END;
$function$;
REVOKE ALL ON FUNCTION public.list_registered_clients_v2(text,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_registered_clients_v2(text,integer,integer) TO authenticated;
COMMIT;
-- Comprobación requerida: invocación como administrador correcto; como cliente/operador = error 42501.
-- No crear automáticamente perfiles de usuarios no confirmados ni transformar visitantes en usuarios Auth.
