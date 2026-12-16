
-- Impide nuevas altas mientras existan cuentas activas heredadas sin RUT.
CREATE OR REPLACE FUNCTION sefel_private.hay_cuentas_activas_sin_rut()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM sefel_private.identidad_persona i
    JOIN auth.users u ON u.id = i.user_id
    LEFT JOIN public.administrador a ON a.id = u.id
    LEFT JOIN public.cuenta_cliente c ON c.user_id = u.id
    LEFT JOIN sefel_private.account_guard g ON g.user_id = u.id
    WHERE i.rut_normalizado IS NULL
      AND u.deleted_at IS NULL
      AND u.email_confirmed_at IS NOT NULL
      AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND NOT COALESCE(g.blocked, false)
      AND NOT COALESCE(g.deletion_pending, false)
      AND g.operation_id IS NULL
      AND (
        (a.id IS NOT NULL AND a.activo)
        OR c.user_id IS NOT NULL
        OR u.raw_user_meta_data ->> 'registro_cliente' = 'true'
      )
  );
$$;
REVOKE ALL ON FUNCTION sefel_private.hay_cuentas_activas_sin_rut() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION sefel_private.registrar_identidad_auth()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_rut text; v_email text; v_tipo text;
BEGIN
  IF NEW.is_anonymous THEN RETURN NEW; END IF;
  v_email := lower(btrim(COALESCE(NEW.email, '')));
  IF v_email = '' THEN RAISE EXCEPTION 'Las cuentas SEFEL requieren un correo electrónico.' USING ERRCODE = '23514'; END IF;
  v_rut := sefel_private.normalizar_rut(NEW.raw_user_meta_data ->> 'rut_persona');
  IF v_rut IS NULL THEN RAISE EXCEPTION 'Se requiere un RUT chileno válido para crear una cuenta SEFEL.' USING ERRCODE = '23514'; END IF;
  IF sefel_private.hay_cuentas_activas_sin_rut() THEN
    RAISE EXCEPTION 'El administrador debe completar el RUT de las cuentas activas existentes antes de permitir nuevos registros.' USING ERRCODE = '55000';
  END IF;
  v_tipo := CASE
    WHEN NEW.raw_user_meta_data ->> 'registro_cliente' = 'true' THEN 'cliente'
    WHEN NEW.raw_user_meta_data ->> 'sefel_tipo_cuenta' = 'operador' THEN 'operador'
    ELSE 'legacy'
  END;
  INSERT INTO sefel_private.identidad_persona(user_id,rut_normalizado,correo_normalizado,tipo_cuenta)
  VALUES (NEW.id,v_rut,v_email,v_tipo);
  RETURN NEW;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'El RUT o el correo ya está asociado a otra cuenta SEFEL.' USING ERRCODE = '23505';
END;
$$;

CREATE OR REPLACE FUNCTION public.sefel_rut_disponible(p_rut text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_rut text;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede validar RUT para invitaciones.' USING ERRCODE = '42501';
  END IF;
  v_rut := sefel_private.normalizar_rut(p_rut);
  IF v_rut IS NULL THEN RAISE EXCEPTION 'El RUT no tiene un formato válido.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM sefel_private.identidad_persona i WHERE i.rut_normalizado = v_rut) THEN RETURN false; END IF;
  IF sefel_private.hay_cuentas_activas_sin_rut() THEN
    RAISE EXCEPTION 'Antes de invitar a un operador, completa el RUT de las cuentas activas existentes desde el directorio de usuarios.' USING ERRCODE = '55000';
  END IF;
  RETURN true;
END;
$$;
