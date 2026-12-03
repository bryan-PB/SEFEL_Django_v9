-- SEFEL: cuentas públicas de clientes, independientes de administradores y
-- de las fichas de cliente recibidas en cotizaciones. No vincular por email:
-- la coincidencia de correos NO demuestra propiedad de solicitudes antiguas.
-- No modifica registros existentes, invitaciones ni permisos internos.

BEGIN;

CREATE TABLE IF NOT EXISTS public.cuenta_cliente (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nombre text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cuenta_cliente_nombre_valido CHECK (
    char_length(btrim(nombre)) BETWEEN 5 AND 120
    AND nombre ~ '[[:alpha:]].*[[:alpha:]]'
  )
);
COMMENT ON TABLE public.cuenta_cliente IS
  'Cuenta de acceso del cliente; no confundir con public.cliente (cotizaciones). No concede permisos internos ni vincula solicitudes por correo.';

ALTER TABLE public.cuenta_cliente ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cuenta_cliente FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.cuenta_cliente TO authenticated;

DROP POLICY IF EXISTS cuenta_cliente_ver_propio ON public.cuenta_cliente;
DROP POLICY IF EXISTS cuenta_cliente_crear_propio ON public.cuenta_cliente;
CREATE POLICY cuenta_cliente_ver_propio
  ON public.cuenta_cliente FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND NOT (SELECT public.is_staff()));
CREATE POLICY cuenta_cliente_crear_propio
  ON public.cuenta_cliente FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND NOT (SELECT public.is_staff()));

COMMIT;
