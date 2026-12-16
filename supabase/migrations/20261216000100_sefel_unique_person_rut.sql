
-- Registro privado de identidad para evitar cuentas duplicadas entre clientes y personal.
CREATE OR REPLACE FUNCTION sefel_private.normalizar_rut(p_rut text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
DECLARE
  v text;
  v_num text;
  v_dv text;
  v_sum integer := 0;
  v_factor integer := 2;
  v_digit integer;
  v_expected text;
  i integer;
BEGIN
  v := upper(regexp_replace(btrim(p_rut), '[.\s]', '', 'g'));
  IF v !~ '^[0-9]{7,8}-[0-9K]$' THEN
    RETURN NULL;
  END IF;
  v_num := split_part(v, '-', 1);
  v_dv := split_part(v, '-', 2);
  IF v_num ~ '^([0-9])\1+$' THEN
    RETURN NULL;
  END IF;
  FOR i IN REVERSE length(v_num)..1 LOOP
    v_sum := v_sum + substr(v_num, i, 1)::integer * v_factor;
    IF v_factor = 7 THEN v_factor := 2; ELSE v_factor := v_factor + 1; END IF;
  END LOOP;
  v_digit := 11 - (v_sum % 11);
  v_expected := CASE WHEN v_digit = 11 THEN '0' WHEN v_digit = 10 THEN 'K' ELSE v_digit::text END;
  IF v_expected <> v_dv THEN RETURN NULL; END IF;
  RETURN v_num || '-' || v_dv;
END;
$$;

CREATE TABLE IF NOT EXISTS sefel_private.identidad_persona (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  rut_normalizado text,
  correo_normalizado text,
  tipo_cuenta text NOT NULL DEFAULT 'legacy',
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE sefel_private.identidad_persona ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE sefel_private.identidad_persona FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sefel_private.normalizar_rut(text) FROM PUBLIC, anon, authenticated, service_role;

-- Se registran las cuentas existentes. Las que no tienen RUT quedan pendientes de completar.
INSERT INTO sefel_private.identidad_persona
  (user_id, rut_normalizado, correo_normalizado, tipo_cuenta)
SELECT
  u.id,
  sefel_private.normalizar_rut(u.raw_user_meta_data ->> 'rut_persona'),
  lower(btrim(u.email)),
  CASE
    WHEN EXISTS (SELECT 1 FROM public.administrador a WHERE a.id = u.id) THEN 'personal'
    WHEN EXISTS (SELECT 1 FROM public.cuenta_cliente c WHERE c.user_id = u.id)
      OR u.raw_user_meta_data ->> 'registro_cliente' = 'true' THEN 'cliente'
    ELSE 'legacy'
  END
FROM auth.users u
WHERE u.email IS NOT NULL AND btrim(u.email) <> ''
ON CONFLICT (user_id) DO UPDATE
SET correo_normalizado = EXCLUDED.correo_normalizado,
    rut_normalizado = COALESCE(sefel_private.identidad_persona.rut_normalizado, EXCLUDED.rut_normalizado),
    tipo_cuenta = CASE
      WHEN sefel_private.identidad_persona.tipo_cuenta = 'legacy' THEN EXCLUDED.tipo_cuenta
      ELSE sefel_private.identidad_persona.tipo_cuenta
    END,
    actualizado_en = now();

CREATE UNIQUE INDEX IF NOT EXISTS identidad_persona_rut_unico
  ON sefel_private.identidad_persona (rut_normalizado)
  WHERE rut_normalizado IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS identidad_persona_correo_unico
  ON sefel_private.identidad_persona (correo_normalizado)
  WHERE correo_normalizado IS NOT NULL;
COMMENT ON TABLE sefel_private.identidad_persona IS
  'Registro privado de RUT y correo normalizados para evitar identidades duplicadas entre cuentas SEFEL.';

CREATE OR REPLACE FUNCTION sefel_private.registrar_identidad_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rut text;
  v_email text;
  v_tipo text;
BEGIN
  IF NEW.is_anonymous THEN RETURN NEW; END IF;
  v_email := lower(btrim(COALESCE(NEW.email, '')));
  IF v_email = '' THEN
    RAISE EXCEPTION 'Las cuentas SEFEL requieren un correo electrónico.' USING ERRCODE = '23514';
  END IF;
  v_rut := sefel_private.normalizar_rut(NEW.raw_user_meta_data ->> 'rut_persona');
  IF v_rut IS NULL THEN
    RAISE EXCEPTION 'Se requiere un RUT chileno válido para crear una cuenta SEFEL.' USING ERRCODE = '23514';
  END IF;
  v_tipo := CASE
    WHEN NEW.raw_user_meta_data ->> 'registro_cliente' = 'true' THEN 'cliente'
    WHEN NEW.raw_user_meta_data ->> 'sefel_tipo_cuenta' = 'operador' THEN 'operador'
    ELSE 'legacy'
  END;
  INSERT INTO sefel_private.identidad_persona
    (user_id, rut_normalizado, correo_normalizado, tipo_cuenta)
  VALUES (NEW.id, v_rut, v_email, v_tipo);
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'El RUT o el correo ya está asociado a otra cuenta SEFEL.' USING ERRCODE = '23505';
END;
$$;

CREATE OR REPLACE FUNCTION sefel_private.sincronizar_correo_identidad_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
BEGIN
  IF NEW.is_anonymous THEN RETURN NEW; END IF;
  v_email := lower(btrim(COALESCE(NEW.email, '')));
  IF v_email = '' THEN
    RAISE EXCEPTION 'Las cuentas SEFEL requieren un correo electrónico.' USING ERRCODE = '23514';
  END IF;
  INSERT INTO sefel_private.identidad_persona
    (user_id, correo_normalizado, tipo_cuenta)
  VALUES (NEW.id, v_email, 'legacy')
  ON CONFLICT (user_id) DO UPDATE
    SET correo_normalizado = EXCLUDED.correo_normalizado,
        actualizado_en = now();
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'El correo ya está asociado a otra cuenta SEFEL.' USING ERRCODE = '23505';
END;
$$;

REVOKE ALL ON FUNCTION sefel_private.registrar_identidad_auth() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sefel_private.sincronizar_correo_identidad_auth() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS sefel_auth_registrar_identidad ON auth.users;
CREATE TRIGGER sefel_auth_registrar_identidad
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION sefel_private.registrar_identidad_auth();
DROP TRIGGER IF EXISTS sefel_auth_sincronizar_correo ON auth.users;
CREATE TRIGGER sefel_auth_sincronizar_correo
AFTER UPDATE OF email ON auth.users
FOR EACH ROW
WHEN (OLD.email IS DISTINCT FROM NEW.email)
EXECUTE FUNCTION sefel_private.sincronizar_correo_identidad_auth();

CREATE OR REPLACE FUNCTION public.sefel_rut_disponible(p_rut text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_rut text;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede validar RUT para invitaciones.' USING ERRCODE = '42501';
  END IF;
  v_rut := sefel_private.normalizar_rut(p_rut);
  IF v_rut IS NULL THEN RAISE EXCEPTION 'El RUT no tiene un formato válido.' USING ERRCODE = '22023'; END IF;
  RETURN NOT EXISTS (SELECT 1 FROM sefel_private.identidad_persona i WHERE i.rut_normalizado = v_rut);
END;
$$;

CREATE OR REPLACE FUNCTION public.sefel_asignar_rut_cuenta(p_user_id uuid, p_rut text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rut text;
  v_email text;
  v_tipo text;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede completar la identificación de una cuenta.' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'Cuenta no válida.' USING ERRCODE = '22023'; END IF;
  v_rut := sefel_private.normalizar_rut(p_rut);
  IF v_rut IS NULL THEN RAISE EXCEPTION 'El RUT no tiene un formato válido.' USING ERRCODE = '22023'; END IF;

  SELECT lower(btrim(u.email)),
    CASE WHEN EXISTS (SELECT 1 FROM public.administrador a WHERE a.id = u.id) THEN 'personal' ELSE 'cliente' END
  INTO v_email, v_tipo
  FROM auth.users u
  WHERE u.id = p_user_id AND u.deleted_at IS NULL
    AND (
      EXISTS (SELECT 1 FROM public.administrador a WHERE a.id = u.id)
      OR EXISTS (SELECT 1 FROM public.cuenta_cliente c WHERE c.user_id = u.id)
      OR u.raw_user_meta_data ->> 'registro_cliente' = 'true'
    )
  FOR UPDATE OF u;

  IF NOT FOUND OR v_email IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'No se encontró una cuenta SEFEL válida para completar.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_rut, 0));

  IF EXISTS (
    SELECT 1 FROM sefel_private.identidad_persona i
    WHERE i.user_id = p_user_id AND i.rut_normalizado IS NOT NULL AND i.rut_normalizado <> v_rut
  ) THEN
    RAISE EXCEPTION 'La cuenta ya tiene un RUT registrado. No se reemplaza automáticamente.' USING ERRCODE = '55000';
  END IF;

  INSERT INTO sefel_private.identidad_persona
    (user_id, rut_normalizado, correo_normalizado, tipo_cuenta)
  VALUES (p_user_id, v_rut, v_email, v_tipo)
  ON CONFLICT (user_id) DO UPDATE
    SET rut_normalizado = EXCLUDED.rut_normalizado,
        correo_normalizado = EXCLUDED.correo_normalizado,
        tipo_cuenta = EXCLUDED.tipo_cuenta,
        actualizado_en = now()
    WHERE sefel_private.identidad_persona.rut_normalizado IS NULL
       OR sefel_private.identidad_persona.rut_normalizado = EXCLUDED.rut_normalizado;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Ese RUT ya está asociado a otra cuenta SEFEL.' USING ERRCODE = '23505';
END;
$$;

CREATE OR REPLACE FUNCTION public.list_staff_management_v4(
  p_search text DEFAULT '', p_limit integer DEFAULT 11, p_offset integer DEFAULT 0
)
RETURNS TABLE(
  id uuid, nombre text, correo text, rol text, activo boolean,
  creado_en timestamptz, revision boolean, rut_registrado boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE needle text := lower(btrim(left(COALESCE(p_search, ''), 200)));
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo administrador' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.id, a.nombre, u.email::text, a.rol,
    (a.activo AND NOT COALESCE(g.blocked, false) AND (u.banned_until IS NULL OR u.banned_until <= now())),
    a.creado_en,
    (g.operation_id IS NOT NULL OR COALESCE(g.deletion_pending, false)),
    (i.rut_normalizado IS NOT NULL)
  FROM public.administrador a
  JOIN auth.users u ON u.id = a.id
  LEFT JOIN sefel_private.account_guard g ON g.user_id = a.id
  LEFT JOIN sefel_private.identidad_persona i ON i.user_id = a.id
  WHERE position(needle IN lower(COALESCE(a.nombre, ''))) > 0
     OR position(needle IN lower(COALESCE(u.email, ''))) > 0
  ORDER BY CASE WHEN a.rol = 'administrador' THEN 0 ELSE 1 END, lower(a.nombre), a.id
  LIMIT least(51, greatest(1, COALESCE(p_limit, 11)))
  OFFSET greatest(0, COALESCE(p_offset, 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.list_registered_clients_v4(
  p_search text DEFAULT '', p_limit integer DEFAULT 51, p_offset integer DEFAULT 0
)
RETURNS TABLE(
  id uuid, nombre text, correo text, registrado_en timestamptz,
  confirmado boolean, activo boolean, revision boolean, rut_registrado boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE needle text := lower(left(COALESCE(p_search, ''), 100));
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo administrador' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    u.id,
    COALESCE(c.nombre, NULLIF(btrim(u.raw_user_meta_data ->> 'nombre_cliente'), ''), 'Cliente sin perfil'),
    u.email::text,
    u.created_at,
    u.email_confirmed_at IS NOT NULL,
    (NOT COALESCE(g.blocked, false) AND (u.banned_until IS NULL OR u.banned_until <= now())),
    (g.operation_id IS NOT NULL OR COALESCE(g.deletion_pending, false)),
    (i.rut_normalizado IS NOT NULL)
  FROM auth.users u
  LEFT JOIN public.cuenta_cliente c ON c.user_id = u.id
  LEFT JOIN sefel_private.account_guard g ON g.user_id = u.id
  LEFT JOIN sefel_private.identidad_persona i ON i.user_id = u.id
  WHERE (c.user_id IS NOT NULL OR u.raw_user_meta_data ->> 'registro_cliente' = 'true')
    AND NOT EXISTS (SELECT 1 FROM public.administrador a WHERE a.id = u.id)
    AND (
      position(needle IN lower(COALESCE(c.nombre, u.raw_user_meta_data ->> 'nombre_cliente', ''))) > 0
      OR position(needle IN lower(COALESCE(u.email, ''))) > 0
    )
  ORDER BY u.created_at DESC, u.id
  LIMIT least(100, greatest(1, COALESCE(p_limit, 51)))
  OFFSET greatest(0, COALESCE(p_offset, 0));
END;
$$;

REVOKE ALL ON FUNCTION public.sefel_rut_disponible(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sefel_asignar_rut_cuenta(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_staff_management_v4(text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_registered_clients_v4(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sefel_rut_disponible(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_asignar_rut_cuenta(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_staff_management_v4(text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_registered_clients_v4(text, integer, integer) TO authenticated;
