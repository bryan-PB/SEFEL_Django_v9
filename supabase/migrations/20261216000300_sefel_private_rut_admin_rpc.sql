
-- Solo el backend puede ejecutar las operaciones de RUT; el actor se valida explícitamente.
DROP FUNCTION IF EXISTS public.sefel_rut_disponible(text);
DROP FUNCTION IF EXISTS public.sefel_asignar_rut_cuenta(uuid, text);

CREATE OR REPLACE FUNCTION public.sefel_rut_disponible(p_rut text, p_actor uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_rut text;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.administrador a
    JOIN auth.users u ON u.id=a.id
    LEFT JOIN sefel_private.account_guard g ON g.user_id=a.id
    WHERE a.id=p_actor AND a.rol='administrador' AND a.activo
      AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until<=now())
      AND NOT COALESCE(g.blocked,false)
      AND NOT COALESCE(g.deletion_pending,false)
      AND g.operation_id IS NULL
  ) THEN RAISE EXCEPTION 'Solo un administrador activo puede validar RUT para invitaciones.' USING ERRCODE='42501'; END IF;
  v_rut:=sefel_private.normalizar_rut(p_rut);
  IF v_rut IS NULL THEN RAISE EXCEPTION 'El RUT no tiene un formato válido.' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM sefel_private.identidad_persona i WHERE i.rut_normalizado=v_rut) THEN RETURN false; END IF;
  IF sefel_private.hay_cuentas_activas_sin_rut() THEN
    RAISE EXCEPTION 'Antes de invitar a un operador, completa el RUT de las cuentas activas existentes desde el directorio de usuarios.' USING ERRCODE='55000';
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.sefel_asignar_rut_cuenta(p_user_id uuid, p_rut text, p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_rut text; v_email text; v_tipo text;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.administrador a
    JOIN auth.users u ON u.id=a.id
    LEFT JOIN sefel_private.account_guard g ON g.user_id=a.id
    WHERE a.id=p_actor AND a.rol='administrador' AND a.activo
      AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until<=now())
      AND NOT COALESCE(g.blocked,false)
      AND NOT COALESCE(g.deletion_pending,false)
      AND g.operation_id IS NULL
  ) THEN RAISE EXCEPTION 'Solo un administrador activo puede completar la identificación de una cuenta.' USING ERRCODE='42501'; END IF;
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'Cuenta no válida.' USING ERRCODE='22023'; END IF;
  v_rut:=sefel_private.normalizar_rut(p_rut);
  IF v_rut IS NULL THEN RAISE EXCEPTION 'El RUT no tiene un formato válido.' USING ERRCODE='22023'; END IF;
  SELECT lower(btrim(u.email)),
    CASE WHEN EXISTS(SELECT 1 FROM public.administrador a WHERE a.id=u.id) THEN 'personal' ELSE 'cliente' END
  INTO v_email,v_tipo
  FROM auth.users u
  WHERE u.id=p_user_id AND u.deleted_at IS NULL
    AND (EXISTS(SELECT 1 FROM public.administrador a WHERE a.id=u.id)
      OR EXISTS(SELECT 1 FROM public.cuenta_cliente c WHERE c.user_id=u.id)
      OR u.raw_user_meta_data->>'registro_cliente'='true')
  FOR UPDATE OF u;
  IF NOT FOUND OR v_email IS NULL OR v_email='' THEN RAISE EXCEPTION 'No se encontró una cuenta SEFEL válida para completar.' USING ERRCODE='22023'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_rut,0));
  IF EXISTS(SELECT 1 FROM sefel_private.identidad_persona i WHERE i.user_id=p_user_id AND i.rut_normalizado IS NOT NULL AND i.rut_normalizado<>v_rut) THEN
    RAISE EXCEPTION 'La cuenta ya tiene un RUT registrado. No se reemplaza automáticamente.' USING ERRCODE='55000';
  END IF;
  INSERT INTO sefel_private.identidad_persona(user_id,rut_normalizado,correo_normalizado,tipo_cuenta)
  VALUES(p_user_id,v_rut,v_email,v_tipo)
  ON CONFLICT(user_id) DO UPDATE SET
    rut_normalizado=EXCLUDED.rut_normalizado,
    correo_normalizado=EXCLUDED.correo_normalizado,
    tipo_cuenta=EXCLUDED.tipo_cuenta,
    actualizado_en=now()
  WHERE sefel_private.identidad_persona.rut_normalizado IS NULL
     OR sefel_private.identidad_persona.rut_normalizado=EXCLUDED.rut_normalizado;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Ese RUT ya está asociado a otra cuenta SEFEL.' USING ERRCODE='23505';
END;
$$;

REVOKE ALL ON FUNCTION public.sefel_rut_disponible(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sefel_asignar_rut_cuenta(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_rut_disponible(text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.sefel_asignar_rut_cuenta(uuid, text, uuid) TO service_role;
