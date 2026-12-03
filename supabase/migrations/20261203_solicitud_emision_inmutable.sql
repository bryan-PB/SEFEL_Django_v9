-- SEFEL: emisión fijada al ingreso de la solicitud, en hora local de Chile.
-- Conserva los valores ya existentes y únicamente completa las fechas vacías
-- con el día ORIGINAL de creación (no con la fecha en que corre la migración).
-- Nunca modifica folios, estados, clientes, archivos ni fechas de vencimiento.

BEGIN;

UPDATE public.solicitud
SET emitida_en = (creado_en AT TIME ZONE 'America/Santiago')::date
WHERE emitida_en IS NULL;

CREATE OR REPLACE FUNCTION public.sefel_fijar_fecha_emision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- No confiar en una fecha de emisión enviada por el cliente.
    NEW.emitida_en := (NEW.creado_en AT TIME ZONE 'America/Santiago')::date;
  ELSIF NEW.emitida_en IS DISTINCT FROM OLD.emitida_en THEN
    RAISE EXCEPTION 'La fecha de emisión es automática y no se puede modificar.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS sefel_fecha_emision_inmutable ON public.solicitud;
CREATE TRIGGER sefel_fecha_emision_inmutable
BEFORE INSERT OR UPDATE ON public.solicitud
FOR EACH ROW
EXECUTE FUNCTION public.sefel_fijar_fecha_emision();

-- Asegura que ninguna solicitud nueva ni histórica quede sin fecha.
ALTER TABLE public.solicitud ALTER COLUMN emitida_en SET NOT NULL;

-- Única vía para que el personal autorizado (administrador u operador)
-- cambie la fecha de vencimiento. No concede UPDATE directo al operador.
CREATE OR REPLACE FUNCTION public.change_request_expiry(
  request_id uuid,
  new_expiry date
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_issued date;
BEGIN
  IF NOT (public.is_admin() OR public.is_operator()) THEN
    RAISE EXCEPTION 'Solo el personal autorizado puede cambiar el vencimiento.'
      USING ERRCODE = '42501';
  END IF;

  SELECT emitida_en INTO v_issued
  FROM public.solicitud WHERE id = request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La solicitud no existe.' USING ERRCODE = 'P0002';
  END IF;

  IF new_expiry IS NOT NULL AND new_expiry < v_issued THEN
    RAISE EXCEPTION 'El vencimiento no puede ser anterior a la emisión.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.solicitud SET vigencia_hasta = new_expiry
  WHERE id = request_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.change_request_expiry(uuid,date)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.change_request_expiry(uuid,date)
TO authenticated;

COMMIT;
