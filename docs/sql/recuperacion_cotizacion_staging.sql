-- PROPUESTA PARA STAGING. NO EJECUTAR EN PRODUCCIÓN SIN PROBAR.
-- La clave de recuperación proviene de un secreto aleatorio generado en el navegador,
-- combinado con ACCESS_HASH_SECRET del servidor mediante HMAC. Solo se guarda el hash.
-- Para utilizar estas RPC, desplegar junto con la versión Edge correspondiente.
BEGIN;

CREATE SCHEMA IF NOT EXISTS sefel_private;
REVOKE ALL ON SCHEMA sefel_private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS sefel_private.quote_receipt (
  id uuid PRIMARY KEY REFERENCES public.solicitud(id) ON DELETE CASCADE,
  proof_hash text NOT NULL CHECK (proof_hash ~ '^[a-f0-9]{64}$'),
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE sefel_private.quote_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sefel_private.quote_receipt FROM PUBLIC, anon, authenticated;

-- Solo Edge Functions con service_role pueden consultar un comprobante.
-- El resultado se revela únicamente si tanto UUID como HMAC coinciden.
CREATE OR REPLACE FUNCTION public.sefel_quote_receipt_lookup(
 p_id uuid,p_proof_hash text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $fn$
 SELECT r.response
 FROM sefel_private.quote_receipt r
 WHERE r.id=p_id
   AND r.proof_hash=p_proof_hash
   AND p_proof_hash ~ '^[a-f0-9]{64}$'
$fn$;

-- Transacción atómica: crea cotización y comprobante; o no crea ninguno.
-- El bloqueo serializa peticiones simultáneas con el mismo UUID.
CREATE OR REPLACE FUNCTION public.sefel_quote_request_once(
 p_id uuid,p_proof_hash text,p_payload jsonb
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO ''
AS $fn$
DECLARE v_previous sefel_private.quote_receipt%rowtype;
DECLARE v_result jsonb;
BEGIN
 IF p_id IS NULL OR p_proof_hash !~ '^[a-f0-9]{64}$'
    OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
   RAISE EXCEPTION 'Solicitud inválida' USING ERRCODE='22023';
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(
   pg_catalog.hashtextextended('sefel-quote:'||p_id::text,33)
 );
 SELECT * INTO v_previous
 FROM sefel_private.quote_receipt
 WHERE id=p_id;
 IF FOUND THEN
   IF v_previous.proof_hash<>p_proof_hash THEN
     RAISE EXCEPTION 'Comprobante incorrecto' USING ERRCODE='42501';
   END IF;
   RETURN v_previous.response || jsonb_build_object('replayed',true);
 END IF;

 -- No usar la RPC desde cliente público: p_payload solo se construye en Edge.
 v_result=public.create_request_v5(
    p_id,
    p_payload->>'nombre',
    p_payload->>'correo',
    p_payload->>'telefono',
    p_payload->>'empresa_rut',
    p_payload->>'razon_social',
    (p_payload->>'acepta_correo')::boolean,
    p_payload->>'servicio',
    p_payload->>'comuna',
    p_payload->>'descripcion',
    (p_payload->>'urgente')::boolean,
    p_payload->>'orden_compra',
    p_payload->>'centro_costo',
    p_payload->'archivos',
    p_payload->>'admin_email',
    p_payload->>'prioridad'
 );
 IF jsonb_typeof(v_result) IS DISTINCT FROM 'object'
    OR v_result->>'id' IS DISTINCT FROM p_id::text
    OR v_result->>'folio' IS NULL THEN
   RAISE EXCEPTION 'Respuesta inválida al crear solicitud';
 END IF;
 INSERT INTO sefel_private.quote_receipt(id,proof_hash,response)
 VALUES (p_id,p_proof_hash,v_result);

 RETURN v_result || jsonb_build_object('replayed',false);
END;
$fn$;

REVOKE ALL ON FUNCTION public.sefel_quote_receipt_lookup(uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sefel_quote_request_once(uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_quote_receipt_lookup(uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sefel_quote_request_once(uuid,text,jsonb) TO service_role;


-- OTP + inserción deben ocurrir en la MISMA transacción. Si falla la inserción
-- del registro definitivo, el consumo del OTP y la cuota se revierten.
-- Una petición repetida con comprobante correcto puede recuperar el folio
-- sin volver a consumir el código; el secreto por sí solo no es suficiente.
CREATE OR REPLACE FUNCTION public.sefel_quote_request_verified_once(
 p_id uuid,p_proof_hash text,p_payload jsonb,
 p_challenge_id uuid,p_email_hash text,p_code_hash text,p_rate_hash text
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO ''
AS $fn$
DECLARE v_previous sefel_private.quote_receipt%rowtype;
DECLARE v_status text;
DECLARE v_result jsonb;
BEGIN
 IF p_id IS NULL OR p_challenge_id IS NULL
   OR p_proof_hash !~ '^[a-f0-9]{64}$'
   OR p_email_hash !~ '^[a-f0-9]{64}$'
   OR p_code_hash !~ '^[a-f0-9]{64}$'
   OR p_rate_hash !~ '^[a-f0-9]{64}$'
   OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'Solicitud inválida' USING ERRCODE='22023'; END IF;

 PERFORM pg_catalog.pg_advisory_xact_lock(
   pg_catalog.hashtextextended('sefel-quote:'||p_id::text,33)
 );
 SELECT * INTO v_previous FROM sefel_private.quote_receipt WHERE id=p_id;
 IF FOUND THEN
   IF v_previous.proof_hash<>p_proof_hash THEN
     RAISE EXCEPTION 'Comprobante incorrecto' USING ERRCODE='42501';
   END IF;
   RETURN v_previous.response || jsonb_build_object('replayed',true);
 END IF;

 -- Solo puede consumirse un código previamente validado para ESTA solicitud.
 -- Esto impide reutilizar un código correcto para varias cargas de adjuntos.
 IF NOT EXISTS (
  SELECT 1 FROM sefel_private.quote_email_challenge
  WHERE id=p_challenge_id AND email_hash=p_email_hash
    AND submission_id=p_id AND prechecks>0
 ) THEN
   RETURN jsonb_build_object('verification_status','invalid');
 END IF;
 v_status=public.sefel_quote_email_consume(
   p_challenge_id,p_email_hash,p_code_hash,p_rate_hash
 );
 IF v_status IS DISTINCT FROM 'verified' THEN
    -- Retornar un estado, no lanzar error: los intentos incorrectos se registran.
    RETURN jsonb_build_object('verification_status',coalesce(v_status,'invalid'));
 END IF;
 v_result=public.sefel_quote_request_once(p_id,p_proof_hash,p_payload);
 -- Si la llamada anterior falla, PostgreSQL revierte también el consumo del OTP.
 RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.sefel_quote_request_verified_once(uuid,text,jsonb,uuid,text,text,text)
 FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_quote_request_verified_once(uuid,text,jsonb,uuid,text,text,text)
 TO service_role;

COMMIT;

-- PRUEBAS EN STAGING:
-- 1. Invocación service_role con el mismo UUID y HMAC crea un único folio.
-- 2. Repetición devuelve replayed:true, mismo folio y ningún correo nuevo.
-- 3. HMAC distinto no revela registro y el intento de escritura falla con 42501.
-- 4. 2 peticiones concurrentes con igual comprobante -> un registro.
-- 5. Error dentro de create_request_v5 revierte tanto recibo como cotización.
-- 6. anon/authenticated no tienen EXECUTE y quote_receipt no es pública.
-- 7. Las funciones no se activan sin ENABLE_QUOTE_RECEIPTS=true en la Edge Function.
