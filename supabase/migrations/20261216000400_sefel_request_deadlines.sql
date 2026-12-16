-- SEFEL: dos plazos independientes de 30 días para cada solicitud.
-- 1) Evaluación interna desde la recepción.
-- 2) Vigencia de la cotización desde que se marca como enviada (estado cotizada).
-- La automatización corre en PostgreSQL mediante pg_cron; no depende de que alguien
-- abra la página. Las fechas históricas de cotización ya existentes se conservan.

BEGIN;

ALTER TABLE public.solicitud
  ADD COLUMN IF NOT EXISTS analisis_vence_en timestamptz,
  ADD COLUMN IF NOT EXISTS cotizada_en timestamptz,
  ADD COLUMN IF NOT EXISTS vencida_por text;

-- Backfill sin cambiar la fecha original ni las vigencias que ya se habían acordado.
UPDATE public.solicitud
SET analisis_vence_en = creado_en + interval '30 days'
WHERE analisis_vence_en IS NULL;

UPDATE public.solicitud s
SET cotizada_en = COALESCE(
  (
    SELECT max(h.cambiado_en)
    FROM public.historial_estado h
    WHERE h.solicitud_id = s.id
      AND h.estado_nuevo = 'cotizada'
  ),
  s.actualizado_en,
  s.creado_en
)
WHERE s.estado = 'cotizada'
  AND s.cotizada_en IS NULL;

-- Solo las cotizaciones históricas que no tenían vencimiento reciben uno calculado.
-- Las fechas ya registradas (incluidas las personalizadas) no se sobrescriben.
UPDATE public.solicitud
SET vigencia_hasta = (cotizada_en AT TIME ZONE 'America/Santiago')::date + 30
WHERE estado = 'cotizada'
  AND vigencia_hasta IS NULL
  AND cotizada_en IS NOT NULL;

-- La vigencia solo tiene sentido cuando la cotización fue enviada. Se limpia
-- cualquier fecha antigua precargada en solicitudes que aún estaban en análisis.
UPDATE public.solicitud
SET vigencia_hasta = NULL
WHERE estado IN ('nueva', 'en_evaluacion');

ALTER TABLE public.solicitud
  ALTER COLUMN analisis_vence_en SET NOT NULL;

ALTER TABLE public.solicitud
  DROP CONSTRAINT IF EXISTS solicitud_estado_check;

ALTER TABLE public.solicitud
  ADD CONSTRAINT solicitud_estado_check
  CHECK (estado IN ('nueva', 'en_evaluacion', 'cotizada', 'cerrada', 'vencida'));

ALTER TABLE public.solicitud
  DROP CONSTRAINT IF EXISTS solicitud_vencida_por_check;

ALTER TABLE public.solicitud
  ADD CONSTRAINT solicitud_vencida_por_check
  CHECK (vencida_por IS NULL OR vencida_por IN ('analisis', 'cotizacion'));

ALTER TABLE public.solicitud
  DROP CONSTRAINT IF EXISTS solicitud_cotizada_vigencia_check;

ALTER TABLE public.solicitud
  ADD CONSTRAINT solicitud_cotizada_vigencia_check
  CHECK (estado <> 'cotizada' OR (vigencia_hasta IS NOT NULL AND cotizada_en IS NOT NULL));

ALTER TABLE public.solicitud
  DROP CONSTRAINT IF EXISTS solicitud_vencida_motivo_check;

ALTER TABLE public.solicitud
  ADD CONSTRAINT solicitud_vencida_motivo_check
  CHECK (estado <> 'vencida' OR vencida_por IS NOT NULL);

CREATE INDEX IF NOT EXISTS solicitud_analisis_pendiente_idx
  ON public.solicitud (analisis_vence_en)
  WHERE estado IN ('nueva', 'en_evaluacion');

CREATE INDEX IF NOT EXISTS solicitud_cotizacion_vencimiento_idx
  ON public.solicitud (vigencia_hasta)
  WHERE estado = 'cotizada';

COMMENT ON COLUMN public.solicitud.analisis_vence_en IS
  'Límite interno de 30 días desde la recepción. Se reinicia solo al reabrir una solicitud vencida/cerrada o devolver una cotizada a evaluación.';
COMMENT ON COLUMN public.solicitud.cotizada_en IS
  'Fecha y hora en que se marcó la cotización como enviada al cliente.';
COMMENT ON COLUMN public.solicitud.vencida_por IS
  'Motivo del estado vencida: analisis (plazo interno) o cotizacion (vigencia de la oferta).';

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
      IF NEW.vigencia_hasta IS NULL OR NEW.vigencia_hasta < v_hoy_chile THEN
        NEW.vigencia_hasta := v_hoy_chile + 30;
      END IF;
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
           OLD.estado IN ('cotizada', 'vencida', 'cerrada')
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

DROP TRIGGER IF EXISTS sefel_guardar_plazos_solicitud ON public.solicitud;
CREATE TRIGGER sefel_guardar_plazos_solicitud
BEFORE INSERT OR UPDATE ON public.solicitud
FOR EACH ROW
EXECUTE FUNCTION public.sefel_guardar_plazos_solicitud();

-- RPC de estado: mantiene los permisos existentes y permite el nuevo estado.
CREATE OR REPLACE FUNCTION public.change_request_status(
  request_id uuid,
  new_status text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT (public.is_admin() OR public.is_operator()) THEN
    RAISE EXCEPTION 'Acceso denegado' USING ERRCODE = '42501';
  END IF;

  IF new_status NOT IN ('nueva', 'en_evaluacion', 'cotizada', 'cerrada', 'vencida') THEN
    RAISE EXCEPTION 'Estado inválido' USING ERRCODE = '22023';
  END IF;

  UPDATE public.solicitud
  SET estado = new_status,
      actualizada_por = auth.uid(),
      actualizado_en = now()
  WHERE id = request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitud inexistente' USING ERRCODE = 'P0002';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.change_request_status(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_request_status(uuid, text)
  TO authenticated;

-- Mantiene el permiso existente para administrador/operador y añade una defensa
-- del lado de PostgreSQL contra fechas pasadas o cotizaciones sin vencimiento.
CREATE OR REPLACE FUNCTION public.change_request_expiry(
  request_id uuid,
  new_expiry date
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_issued date;
  v_status text;
  v_hoy_chile date := (now() AT TIME ZONE 'America/Santiago')::date;
BEGIN
  IF NOT (public.is_admin() OR public.is_operator()) THEN
    RAISE EXCEPTION 'Solo el personal autorizado puede cambiar el vencimiento.'
      USING ERRCODE = '42501';
  END IF;

  SELECT emitida_en, estado
  INTO v_issued, v_status
  FROM public.solicitud
  WHERE id = request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La solicitud no existe.' USING ERRCODE = 'P0002';
  END IF;

  IF v_status <> 'cotizada' THEN
    RAISE EXCEPTION 'La vigencia solo se puede ajustar después de enviar la cotización.'
      USING ERRCODE = '55000';
  END IF;

  IF new_expiry IS NOT NULL AND new_expiry < v_hoy_chile THEN
    RAISE EXCEPTION 'No se puede establecer una fecha anterior a hoy.'
      USING ERRCODE = '22023';
  END IF;

  IF new_expiry IS NOT NULL AND new_expiry < v_issued THEN
    RAISE EXCEPTION 'El vencimiento no puede ser anterior a la emisión.'
      USING ERRCODE = '22023';
  END IF;

  IF v_status = 'cotizada' AND new_expiry IS NULL THEN
    RAISE EXCEPTION 'Una cotización enviada debe conservar su fecha de vencimiento.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.solicitud
  SET vigencia_hasta = new_expiry
  WHERE id = request_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.change_request_expiry(uuid, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_request_expiry(uuid, date)
  TO authenticated;

-- Proceso idempotente: marca solicitudes que superaron cualquiera de los plazos.
CREATE OR REPLACE FUNCTION public.sefel_actualizar_vencimientos()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actualizadas integer;
  v_hoy_chile date := (now() AT TIME ZONE 'America/Santiago')::date;
BEGIN
  UPDATE public.solicitud
  SET estado = 'vencida',
      actualizada_por = NULL,
      actualizado_en = now()
  WHERE (
      estado IN ('nueva', 'en_evaluacion')
      AND now() >= analisis_vence_en
    )
    OR (
      estado = 'cotizada'
      AND vigencia_hasta IS NOT NULL
      AND v_hoy_chile > vigencia_hasta
    );

  GET DIAGNOSTICS v_actualizadas = ROW_COUNT;
  RETURN v_actualizadas;
END;
$function$;

REVOKE ALL ON FUNCTION public.sefel_actualizar_vencimientos()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_actualizar_vencimientos()
  TO postgres, service_role;

-- Una ejecución cada 15 minutos. Se reemplaza el job si ya existía para evitar duplicados.
DO $schedule$
DECLARE
  v_job_id bigint;
BEGIN
  FOR v_job_id IN
    SELECT jobid
    FROM cron.job
    WHERE jobname = 'sefel-request-expiry-every-15-min'
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;

  PERFORM cron.schedule(
    'sefel-request-expiry-every-15-min',
    '*/15 * * * *',
    'SELECT public.sefel_actualizar_vencimientos();'
  );
END;
$schedule$;

-- Sin esperar al primer ciclo del cron, procesa inmediatamente cualquier vencimiento pendiente.
SELECT public.sefel_actualizar_vencimientos();

COMMIT;
