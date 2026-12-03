-- SEFEL: listado de personas con CUENTA DE CLIENTE creada, no
-- fichas de cotización (public.cliente). Solo consulta de administrador.
-- El correo se obtiene de auth.users, sin copiarlo a una segunda tabla.
-- No modifica perfiles, correos, solicitudes ni permisos del operador.

BEGIN;

CREATE OR REPLACE FUNCTION public.list_registered_clients(
  p_search text DEFAULT '',
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(nombre text, correo text, registrado_en timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_search text := lower(left(btrim(coalesce(p_search, '')), 100));
BEGIN
  -- Este control es del servidor, no solo del botón de la intranet.
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede consultar las cuentas de clientes.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT account.nombre, auth_user.email::text, account.creado_en
    FROM public.cuenta_cliente AS account
    JOIN auth.users AS auth_user ON auth_user.id = account.user_id
    WHERE v_search = ''
       OR position(v_search IN lower(account.nombre)) > 0
       OR position(v_search IN lower(coalesce(auth_user.email, ''))) > 0
    ORDER BY account.creado_en DESC, account.user_id DESC
    LIMIT least(greatest(coalesce(p_limit, 50), 1), 100)
    OFFSET least(greatest(coalesce(p_offset, 0), 0), 100000);
END;
$function$;

REVOKE ALL ON FUNCTION public.list_registered_clients(text,integer,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_registered_clients(text,integer,integer)
  TO authenticated;

COMMENT ON FUNCTION public.list_registered_clients(text,integer,integer) IS
  'Solo administrador: buscar nombres y correos de cuentas confirmadas con perfil cuenta_cliente. No muestra fichas de cotizaciones.';

COMMIT;
