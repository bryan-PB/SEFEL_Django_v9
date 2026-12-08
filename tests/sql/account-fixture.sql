\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, created_at timestamptz NOT NULL DEFAULT now(),email_confirmed_at timestamptz, banned_until timestamptz,raw_user_meta_data jsonb DEFAULT '{}');
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users ON DELETE CASCADE,created_at timestamptz NOT NULL);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('session_id',current_setting('test.session',true)) $$;
CREATE TABLE public.administrador(id uuid PRIMARY KEY REFERENCES auth.users(id),nombre text NOT NULL,rol text NOT NULL,activo boolean NOT NULL DEFAULT true,creado_en timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.cuenta_cliente(user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,nombre text NOT NULL);
CREATE TABLE public.solicitud(id uuid PRIMARY KEY,actualizada_por uuid REFERENCES public.administrador(id),descripcion text NOT NULL);
CREATE TABLE public.historial_estado(id uuid PRIMARY KEY,administrador_id uuid REFERENCES public.administrador(id),solicitud_id uuid REFERENCES public.solicitud(id));
ALTER TABLE public.cuenta_cliente ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON public.cuenta_cliente FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
-- Reproducir los permisos reales: service_role no puede leer auth.users ni auth.sessions.
REVOKE ALL ON auth.users,auth.sessions FROM service_role;
GRANT ALL ON public.administrador,public.cuenta_cliente,public.solicitud,public.historial_estado TO service_role;
GRANT SELECT,INSERT ON public.cuenta_cliente TO authenticated;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.administrador WHERE id=auth.uid() AND activo AND rol='administrador') $$;
CREATE FUNCTION public.is_operator() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.administrador WHERE id=auth.uid() AND activo AND rol='operador') $$;
CREATE FUNCTION public.is_staff() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.administrador WHERE id=auth.uid() AND activo) $$;
INSERT INTO auth.users(id,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000001','{}'),
 ('00000000-0000-4000-8000-000000000002','{}'),
 ('00000000-0000-4000-8000-000000000003','{"registro_cliente":true}'),
 ('00000000-0000-4000-8000-000000000004','{"registro_cliente":true}');
UPDATE auth.users SET email=CASE id::text
 WHEN '00000000-0000-4000-8000-000000000002' THEN 'operador@example.test'
 WHEN '00000000-0000-4000-8000-000000000003' THEN 'cliente@example.test'
 ELSE 'otra@example.test' END;
INSERT INTO public.administrador(id,nombre,rol,activo) VALUES('00000000-0000-4000-8000-000000000001','Administrador','administrador',true),('00000000-0000-4000-8000-000000000002','Operador','operador',true);
INSERT INTO public.cuenta_cliente VALUES('00000000-0000-4000-8000-000000000003','Cliente');
INSERT INTO auth.sessions VALUES('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000003',now()-interval '1 hour');
INSERT INTO public.solicitud VALUES('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','Cotización de prueba');
INSERT INTO public.historial_estado VALUES('30000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001');

CREATE SCHEMA storage;
CREATE TABLE storage.objects(id uuid PRIMARY KEY,owner uuid,owner_id text);

CREATE ROLE supabase_auth_admin NOLOGIN;
GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;
GRANT SELECT,DELETE ON auth.users TO supabase_auth_admin;
