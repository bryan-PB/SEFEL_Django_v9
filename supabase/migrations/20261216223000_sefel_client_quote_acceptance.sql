-- SEFEL: vinculación segura de solicitudes y aceptación de cotizaciones por clientes.
-- Las solicitudes históricas no se vinculan por coincidencia de correo: el cliente
-- debe demostrar acceso al correo de contacto mediante un código OTP de 10 minutos.

BEGIN;

ALTER TABLE public.solicitud
  ADD COLUMN IF NOT EXISTS aceptada_en timestamptz,
  ADD COLUMN IF NOT EXISTS aceptada_por uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.solicitud
  DROP CONSTRAINT IF EXISTS solicitud_estado_check;
ALTER TABLE public.solicitud
  ADD CONSTRAINT solicitud_estado_check
  CHECK (estado IN ('nueva', 'en_evaluacion', 'cotizada', 'aceptada', 'cerrada', 'vencida'));

ALTER TABLE public.solicitud
  DROP CONSTRAINT IF EXISTS solicitud_aceptada_metadata_check;
ALTER TABLE public.solicitud
  ADD CONSTRAINT solicitud_aceptada_metadata_check
  CHECK (estado <> 'aceptada' OR (aceptada_en IS NOT NULL AND aceptada_por IS NOT NULL));

ALTER TABLE public.historial_estado
  ADD COLUMN IF NOT EXISTS actor_cliente_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS actor_cliente_nombre text;

CREATE TABLE IF NOT EXISTS sefel_private.cliente_solicitud_access (
  solicitud_id uuid PRIMARY KEY REFERENCES public.solicitud(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  correo_verificado_hash text NOT NULL CHECK (correo_verificado_hash ~ '^[a-f0-9]{64}$'),
  verificada_en timestamptz NOT NULL DEFAULT now(),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cliente_solicitud_access_user_idx
  ON sefel_private.cliente_solicitud_access(user_id, creado_en DESC);

CREATE TABLE IF NOT EXISTS sefel_private.cliente_solicitud_claim_challenge (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  solicitud_id uuid NOT NULL REFERENCES public.solicitud(id) ON DELETE CASCADE,
  email_hash text NOT NULL CHECK (email_hash ~ '^[a-f0-9]{64}$'),
  ip_hash text NOT NULL CHECK (ip_hash ~ '^[a-f0-9]{64}$'),
  code_hash text NOT NULL CHECK (code_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes'),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  consumed_at timestamptz
);
CREATE INDEX IF NOT EXISTS cliente_solicitud_claim_ip_created_idx
  ON sefel_private.cliente_solicitud_claim_challenge(ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS cliente_solicitud_claim_email_created_idx
  ON sefel_private.cliente_solicitud_claim_challenge(email_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS cliente_solicitud_claim_user_created_idx
  ON sefel_private.cliente_solicitud_claim_challenge(user_id, created_at DESC);

ALTER TABLE sefel_private.cliente_solicitud_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE sefel_private.cliente_solicitud_claim_challenge ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE sefel_private.cliente_solicitud_access FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE sefel_private.cliente_solicitud_claim_challenge FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA sefel_private TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE sefel_private.cliente_solicitud_access TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE sefel_private.cliente_solicitud_claim_challenge TO service_role;

CREATE OR REPLACE FUNCTION public.sefel_cliente_solicitud_claim_start(
  p_challenge_id uuid,
  p_user_id uuid,
  p_solicitud_id uuid,
  p_email_hash text,
  p_ip_hash text,
  p_code_hash text
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_ip_count integer;
  v_email_count integer;
  v_existing_user uuid;
BEGIN
  IF p_challenge_id IS NULL OR p_user_id IS NULL OR p_solicitud_id IS NULL
     OR p_email_hash IS NULL OR p_email_hash !~ '^[a-f0-9]{64}$'
     OR p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$'
     OR p_code_hash IS NULL OR p_code_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN 'invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    JOIN public.cuenta_cliente c ON c.user_id = u.id
    LEFT JOIN sefel_private.account_guard g ON g.user_id = u.id
    WHERE u.id = p_user_id
      AND u.email_confirmed_at IS NOT NULL
      AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND NOT COALESCE(g.blocked, false)
      AND NOT COALESCE(g.deletion_pending, false)
      AND NOT EXISTS (SELECT 1 FROM public.administrador a WHERE a.id = u.id)
  ) THEN
    RETURN 'unavailable';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.solicitud s WHERE s.id = p_solicitud_id) THEN
    RETURN 'unavailable';
  END IF;

  SELECT a.user_id INTO v_existing_user
  FROM sefel_private.cliente_solicitud_access a
  WHERE a.solicitud_id = p_solicitud_id;

  IF FOUND THEN
    IF v_existing_user = p_user_id THEN RETURN 'already_linked'; END IF;
    RETURN 'unavailable';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('sefel-client-claim-ip:' || p_ip_hash, 41)
  );
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('sefel-client-claim-email:' || p_email_hash, 42)
  );

  SELECT count(*) INTO v_ip_count
  FROM sefel_private.cliente_solicitud_claim_challenge
  WHERE ip_hash = p_ip_hash
    AND created_at > now() - interval '15 minutes';

  SELECT count(*) INTO v_email_count
  FROM sefel_private.cliente_solicitud_claim_challenge
  WHERE email_hash = p_email_hash
    AND created_at > now() - interval '15 minutes';

  IF v_ip_count >= 3 OR v_email_count >= 3 THEN
    RETURN 'rate_limited';
  END IF;

  -- Solo el último código emitido para este usuario y folio permanece vigente.
  UPDATE sefel_private.cliente_solicitud_claim_challenge
  SET consumed_at = now()
  WHERE user_id = p_user_id
    AND solicitud_id = p_solicitud_id
    AND consumed_at IS NULL;

  INSERT INTO sefel_private.cliente_solicitud_claim_challenge
    (id, user_id, solicitud_id, email_hash, ip_hash, code_hash)
  VALUES
    (p_challenge_id, p_user_id, p_solicitud_id, p_email_hash, p_ip_hash, p_code_hash);

  RETURN 'started';
EXCEPTION
  WHEN unique_violation THEN RETURN 'invalid';
END;
$function$;

CREATE OR REPLACE FUNCTION public.sefel_cliente_solicitud_claim_cancel(
  p_challenge_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path TO ''
AS $function$
  UPDATE sefel_private.cliente_solicitud_claim_challenge
  SET consumed_at = now()
  WHERE id = p_challenge_id
    AND user_id = p_user_id
    AND consumed_at IS NULL;
$function$;

CREATE OR REPLACE FUNCTION public.sefel_cliente_vincular_solicitud(
  p_challenge_id uuid,
  p_code_hash text
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_challenge sefel_private.cliente_solicitud_claim_challenge%ROWTYPE;
  v_existing_user uuid;
BEGIN
  IF v_user_id IS NULL
     OR NOT public.sefel_account_allowed()
     OR NOT EXISTS (SELECT 1 FROM public.cuenta_cliente c WHERE c.user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.administrador a WHERE a.id = v_user_id) THEN
    RAISE EXCEPTION 'Solo una cuenta de cliente activa puede vincular solicitudes.'
      USING ERRCODE = '42501';
  END IF;

  IF p_challenge_id IS NULL OR p_code_hash IS NULL
     OR p_code_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN false;
  END IF;

  SELECT * INTO v_challenge
  FROM sefel_private.cliente_solicitud_claim_challenge
  WHERE id = p_challenge_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_challenge.consumed_at IS NOT NULL
     OR v_challenge.expires_at <= now()
     OR v_challenge.attempts >= 5 THEN
    RETURN false;
  END IF;

  IF v_challenge.code_hash <> p_code_hash THEN
    UPDATE sefel_private.cliente_solicitud_claim_challenge
    SET attempts = attempts + 1
    WHERE id = p_challenge_id;
    RETURN false;
  END IF;

  PERFORM 1
  FROM public.solicitud s
  WHERE s.id = v_challenge.solicitud_id
  FOR UPDATE;

  IF NOT FOUND THEN
    UPDATE sefel_private.cliente_solicitud_claim_challenge
    SET consumed_at = now()
    WHERE id = p_challenge_id;
    RETURN false;
  END IF;

  SELECT a.user_id INTO v_existing_user
  FROM sefel_private.cliente_solicitud_access a
  WHERE a.solicitud_id = v_challenge.solicitud_id
  FOR UPDATE;

  IF FOUND AND v_existing_user <> v_user_id THEN
    UPDATE sefel_private.cliente_solicitud_claim_challenge
    SET consumed_at = now()
    WHERE id = p_challenge_id;
    RETURN false;
  END IF;

  IF NOT FOUND THEN
    INSERT INTO sefel_private.cliente_solicitud_access
      (solicitud_id, user_id, correo_verificado_hash)
    VALUES
      (v_challenge.solicitud_id, v_user_id, v_challenge.email_hash);
  END IF;

  UPDATE sefel_private.cliente_solicitud_claim_challenge
  SET consumed_at = now()
  WHERE id = p_challenge_id;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sefel_cliente_mis_solicitudes()
RETURNS TABLE (
  id uuid,
  folio bigint,
  creado_en timestamptz,
  servicio_id text,
  servicio_nombre text,
  comuna text,
  descripcion text,
  estado text,
  cotizada_en timestamptz,
  vigencia_hasta date,
  aceptada_en timestamptz,
  vencida_por text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
BEGIN
  IF v_user_id IS NULL
     OR NOT public.sefel_account_allowed()
     OR NOT EXISTS (SELECT 1 FROM public.cuenta_cliente c WHERE c.user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.administrador a WHERE a.id = v_user_id) THEN
    RAISE EXCEPTION 'Solo una cuenta de cliente activa puede consultar sus solicitudes.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    s.id, s.folio, s.creado_en, s.servicio_id, sv.nombre,
    s.comuna, s.descripcion, s.estado, s.cotizada_en,
    s.vigencia_hasta, s.aceptada_en, s.vencida_por
  FROM sefel_private.cliente_solicitud_access a
  JOIN public.solicitud s ON s.id = a.solicitud_id
  JOIN public.servicio sv ON sv.id = s.servicio_id
  WHERE a.user_id = v_user_id
  ORDER BY s.creado_en DESC, s.folio DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sefel_cliente_aceptar_cotizacion(
  p_solicitud_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_request public.solicitud%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'America/Santiago')::date;
BEGIN
  IF v_user_id IS NULL
     OR NOT public.sefel_account_allowed()
     OR NOT EXISTS (SELECT 1 FROM public.cuenta_cliente c WHERE c.user_id = v_user_id)
     OR EXISTS (SELECT 1 FROM public.administrador a WHERE a.id = v_user_id) THEN
    RAISE EXCEPTION 'Solo una cuenta de cliente activa puede aceptar cotizaciones.'
      USING ERRCODE = '42501';
  END IF;

  IF p_solicitud_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM sefel_private.cliente_solicitud_access a
    WHERE a.solicitud_id = p_solicitud_id
      AND a.user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'La solicitud no está vinculada a esta cuenta.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_request
  FROM public.solicitud s
  WHERE s.id = p_solicitud_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La solicitud no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_request.estado = 'aceptada' THEN
    RETURN jsonb_build_object(
      'accepted', true,
      'estado', 'aceptada',
      'aceptada_en', v_request.aceptada_en,
      'already_accepted', true
    );
  END IF;

  IF v_request.estado <> 'cotizada' THEN
    RAISE EXCEPTION 'Solo se puede aceptar una cotización vigente.'
      USING ERRCODE = '55000';
  END IF;

  IF v_request.vigencia_hasta IS NULL THEN
    RAISE EXCEPTION 'La cotización no tiene una fecha de vigencia registrada.'
      USING ERRCODE = '23514';
  END IF;

  IF v_today > v_request.vigencia_hasta THEN
    UPDATE public.solicitud
    SET estado = 'vencida',
        actualizada_por = NULL,
        actualizado_en = now()
    WHERE id = p_solicitud_id;

    RETURN jsonb_build_object(
      'accepted', false,
      'estado', 'vencida',
      'message', 'La vigencia de la cotización terminó.'
    );
  END IF;

  UPDATE public.solicitud
  SET estado = 'aceptada',
      aceptada_en = now(),
      aceptada_por = v_user_id,
      actualizada_por = NULL,
      actualizado_en = now()
  WHERE id = p_solicitud_id;

  RETURN jsonb_build_object(
    'accepted', true,
    'estado', 'aceptada',
    'aceptada_en', now(),
    'already_accepted', false
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.sefel_validar_aceptacion_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.estado = 'aceptada'
       OR NEW.aceptada_en IS NOT NULL
       OR NEW.aceptada_por IS NOT NULL THEN
      RAISE EXCEPTION 'Una solicitud no puede crearse como aceptada.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.estado = 'aceptada' AND OLD.estado IS DISTINCT FROM 'aceptada' THEN
    IF OLD.estado <> 'cotizada'
       OR NEW.aceptada_en IS NULL
       OR NEW.aceptada_por IS NULL
       OR NEW.aceptada_por IS DISTINCT FROM (SELECT auth.uid())
       OR NOT EXISTS (
         SELECT 1 FROM public.cuenta_cliente c
         WHERE c.user_id = NEW.aceptada_por
       )
       OR EXISTS (
         SELECT 1 FROM public.administrador a
         WHERE a.id = NEW.aceptada_por
       ) THEN
      RAISE EXCEPTION 'La aceptación debe provenir de la cuenta del cliente vinculada.'
        USING ERRCODE = '42501';
    END IF;

  ELSIF OLD.estado = 'aceptada'
        AND NEW.estado NOT IN ('aceptada', 'cerrada', 'nueva', 'en_evaluacion') THEN
    RAISE EXCEPTION 'Una cotización aceptada solo puede cerrarse o reabrirse para evaluación.'
      USING ERRCODE = '55000';

  ELSIF OLD.estado = 'aceptada'
        AND NEW.estado IN ('nueva', 'en_evaluacion') THEN
    NEW.aceptada_en := NULL;
    NEW.aceptada_por := NULL;

  ELSIF NEW.aceptada_en IS DISTINCT FROM OLD.aceptada_en
        OR NEW.aceptada_por IS DISTINCT FROM OLD.aceptada_por THEN
    RAISE EXCEPTION 'Los datos de aceptación no se pueden editar directamente.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.estado = 'aceptada'
     AND (NEW.aceptada_en IS NULL OR NEW.aceptada_por IS NULL) THEN
    RAISE EXCEPTION 'La cotización aceptada debe conservar su fecha y autor.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS sefel_validar_aceptacion_solicitud ON public.solicitud;
CREATE TRIGGER sefel_validar_aceptacion_solicitud
BEFORE INSERT OR UPDATE ON public.solicitud
FOR EACH ROW EXECUTE FUNCTION public.sefel_validar_aceptacion_solicitud();

CREATE OR REPLACE FUNCTION public.log_request_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor_cliente_id uuid := (SELECT auth.uid());
  v_actor_cliente_nombre text;
BEGIN
  IF OLD.estado IS DISTINCT FROM NEW.estado THEN
    SELECT c.nombre INTO v_actor_cliente_nombre
    FROM public.cuenta_cliente c
    WHERE c.user_id = v_actor_cliente_id;

    INSERT INTO public.historial_estado(
      solicitud_id,
      administrador_id,
      estado_anterior,
      estado_nuevo,
      actor_cliente_id,
      actor_cliente_nombre
    )
    VALUES(
      NEW.id,
      NEW.actualizada_por,
      OLD.estado,
      NEW.estado,
      CASE WHEN v_actor_cliente_nombre IS NOT NULL THEN v_actor_cliente_id ELSE NULL END,
      v_actor_cliente_nombre
    );
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sefel_guardar_plazos_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_hoy_chile date := (now() AT TIME ZONE 'America/Santiago')::date;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.analisis_vence_en IS NULL THEN
      NEW.analisis_vence_en := NEW.creado_en + interval '30 days';
    END IF;

    IF NEW.estado = 'cotizada' THEN
      NEW.cotizada_en := COALESCE(NEW.cotizada_en, now());
      NEW.vigencia_hasta := v_hoy_chile + 30;
    END IF;

    RETURN NEW;
  END IF;

  -- El plazo de análisis no se puede alterar desde el navegador o una edición directa.
  -- Solo se renueva mediante una transición explícita de reapertura.
  IF NEW.analisis_vence_en IS DISTINCT FROM OLD.analisis_vence_en THEN
    RAISE EXCEPTION 'El plazo de análisis es automático y no se puede editar directamente.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.cotizada_en IS DISTINCT FROM OLD.cotizada_en
     AND NOT (
       NEW.estado IS DISTINCT FROM OLD.estado
       AND (
         NEW.estado = 'cotizada'
         OR (
           OLD.estado IN ('cotizada', 'vencida', 'cerrada', 'aceptada')
           AND NEW.estado IN ('nueva', 'en_evaluacion')
         )
       )
     ) THEN
    RAISE EXCEPTION 'La fecha de envío de la cotización es automática.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.vencida_por IS DISTINCT FROM OLD.vencida_por
     AND NEW.estado IS NOT DISTINCT FROM OLD.estado THEN
    RAISE EXCEPTION 'El motivo de vencimiento es automático.'
      USING ERRCODE = '23514';
  END IF;

  -- No se permiten fechas pasadas nuevas, aunque se intente modificar la petición
  -- directamente desde el cliente y no desde el formulario.
  IF NEW.vigencia_hasta IS DISTINCT FROM OLD.vigencia_hasta
     AND NEW.vigencia_hasta IS NOT NULL
     AND NEW.vigencia_hasta < v_hoy_chile THEN
    RAISE EXCEPTION 'No se puede establecer una fecha de vencimiento anterior a hoy.'
      USING ERRCODE = '22023';
  END IF;

  IF NEW.estado IS DISTINCT FROM OLD.estado THEN
    -- Si el equipo intenta cotizar después del plazo interno, primero se registra
    -- el vencimiento de análisis; no se permite saltarse ese estado por una carrera
    -- entre el usuario y el siguiente ciclo de pg_cron.
    IF NEW.estado = 'cotizada'
       AND OLD.estado IN ('nueva', 'en_evaluacion')
       AND now() >= OLD.analisis_vence_en THEN
      NEW.estado := 'vencida';
      NEW.vencida_por := 'analisis';
      RETURN NEW;
    END IF;

    IF NEW.estado = 'cotizada' THEN
      -- Cambiar a Cotizada representa el envío de la oferta al cliente.
      NEW.cotizada_en := now();
      NEW.vigencia_hasta := v_hoy_chile + 30;
      NEW.vencida_por := NULL;

    ELSIF NEW.estado = 'vencida' THEN
      IF OLD.estado IN ('nueva', 'en_evaluacion')
         AND now() >= OLD.analisis_vence_en THEN
        NEW.vencida_por := 'analisis';
      ELSIF OLD.estado = 'cotizada'
         AND OLD.vigencia_hasta IS NOT NULL
         AND v_hoy_chile > OLD.vigencia_hasta THEN
        NEW.vencida_por := 'cotizacion';
      ELSE
        RAISE EXCEPTION 'La solicitud todavía no cumple las condiciones para vencer.'
          USING ERRCODE = '22023';
      END IF;

    ELSIF NEW.estado = 'cerrada' THEN
      -- Si se cerró después de vencer, se conserva el motivo para trazabilidad.
      IF OLD.estado <> 'vencida' THEN
        NEW.vencida_por := NULL;
      END IF;

    ELSE
      NEW.vencida_por := NULL;

      -- Reabrir una solicitud vencida/cerrada o devolver una cotizada a evaluación
      -- inicia un nuevo ciclo interno de 30 días y retira la vigencia anterior.
      IF OLD.estado IN ('vencida', 'cotizada', 'cerrada')
         AND NEW.estado IN ('nueva', 'en_evaluacion') THEN
        NEW.analisis_vence_en := now() + interval '30 days';
        NEW.cotizada_en := NULL;
        NEW.vigencia_hasta := NULL;
      END IF;
    END IF;
  ELSIF NEW.estado = 'cotizada' AND NEW.vigencia_hasta IS NULL THEN
    RAISE EXCEPTION 'Una cotización debe tener una fecha de vencimiento.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.sefel_cliente_solicitud_claim_start(uuid,uuid,uuid,text,text,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sefel_cliente_solicitud_claim_cancel(uuid,uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sefel_cliente_vincular_solicitud(uuid,text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.sefel_cliente_mis_solicitudes()
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.sefel_cliente_aceptar_cotizacion(uuid)
  FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.sefel_cliente_solicitud_claim_start(uuid,uuid,uuid,text,text,text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.sefel_cliente_solicitud_claim_cancel(uuid,uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.sefel_cliente_vincular_solicitud(uuid,text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_cliente_mis_solicitudes()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_cliente_aceptar_cotizacion(uuid)
  TO authenticated;

COMMENT ON TABLE sefel_private.cliente_solicitud_access IS
  'Vínculo privado entre una cuenta de cliente y una solicitud, creado solo tras verificar por OTP el correo de contacto de esa solicitud.';
COMMENT ON COLUMN public.solicitud.aceptada_en IS
  'Fecha y hora en que el cliente confirmó la aceptación de la cotización.';
COMMENT ON COLUMN public.solicitud.aceptada_por IS
  'Cuenta Auth del cliente que aceptó la cotización. La aceptación solo se registra mediante la RPC segura del cliente.';

SELECT cron.schedule(
  'sefel-client-quote-claim-cleanup-daily',
  '18 4 * * *',
  $job$DELETE FROM sefel_private.cliente_solicitud_claim_challenge
       WHERE created_at < now() - interval '24 hours';$job$
);

COMMIT;
