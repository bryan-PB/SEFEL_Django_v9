-- Datos exclusivamente sintéticos para CP-17 y CP-18.
\set ON_ERROR_STOP on
BEGIN;
CREATE TABLE public.historial_estado (
 id uuid PRIMARY KEY, solicitud_id uuid NOT NULL REFERENCES public.solicitud(id),
 administrador_id uuid NOT NULL REFERENCES public.administrador(id),
 estado_anterior text NOT NULL, estado_nuevo text NOT NULL, creado_en timestamptz NOT NULL DEFAULT now()
);
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-4000-8000-000000000001','qa-c1@example.test',now()),
 ('10000000-0000-4000-8000-000000000002','qa-c2@example.test',now()),
 ('10000000-0000-4000-8000-000000000003','qa-admin@example.test',now());
INSERT INTO public.cuenta_cliente(user_id,nombre) VALUES
 ('10000000-0000-4000-8000-000000000001','Cliente QA Uno'),
 ('10000000-0000-4000-8000-000000000002','Cliente QA Dos');
INSERT INTO public.administrador(id,rol,activo) VALUES
 ('10000000-0000-4000-8000-000000000003','administrador',true);
SELECT public.create_request_v5(
 '20000000-0000-4000-8000-000000000001','Cliente QA Uno','qa-c1@example.test','+56912345678',NULL,NULL,false,
 'estructuras','Chillán','Solicitud ficticia de estructura metálica para prueba de recuperación.',false,NULL,NULL,
 '[{"nombre_original":"plano.pdf","ruta_storage":"qa/solicitud-1/plano.pdf","tipo_mime":"application/pdf","tamano_bytes":1024}]',NULL,'normal');
SELECT public.create_request_v5(
 '20000000-0000-4000-8000-000000000002','Cliente QA Dos','qa-c2@example.test','+56987654321',NULL,NULL,false,
 'obra_civil','Concepción','Solicitud ficticia de obra civil para comprobar vínculos y restauración.',false,NULL,NULL,
 '[{"nombre_original":"plano.pdf","ruta_storage":"qa/solicitud-2/plano.pdf","tipo_mime":"application/pdf","tamano_bytes":2048}]',NULL,'normal');
UPDATE public.solicitud SET estado='en_evaluacion';
INSERT INTO public.historial_estado(id,solicitud_id,administrador_id,estado_anterior,estado_nuevo) VALUES
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','nueva','en_evaluacion'),
 ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','nueva','en_evaluacion');
-- Políticas representativas del acceso administrativo y perfil propio en QA.
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
GRANT SELECT ON public.solicitud,public.archivo_solicitud,public.historial_estado,public.cuenta_cliente TO authenticated,anon;
ALTER TABLE public.solicitud ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archivo_solicitud ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historial_estado ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cuenta_cliente ENABLE ROW LEVEL SECURITY;
CREATE POLICY qa_admin_read ON public.solicitud FOR SELECT TO authenticated USING(public.is_admin());
CREATE POLICY qa_admin_read ON public.archivo_solicitud FOR SELECT TO authenticated USING(public.is_admin());
CREATE POLICY qa_admin_read ON public.historial_estado FOR SELECT TO authenticated USING(public.is_admin());
CREATE POLICY qa_profile_read ON public.cuenta_cliente FOR SELECT TO authenticated USING(user_id=auth.uid());
COMMIT;
