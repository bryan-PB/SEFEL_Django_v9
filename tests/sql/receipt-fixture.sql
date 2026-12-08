-- Esquema mínimo de SEFEL para pruebas SQL aisladas en PostgreSQL 16.
-- NO incluye registros reales, claves ni acceso a la instancia productiva.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text,
 created_at timestamptz DEFAULT now(),
 email_confirmed_at timestamptz,
 raw_user_meta_data jsonb DEFAULT '{}'::jsonb
);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
 AS $$ SELECT nullif(current_setting('sefel.test.uid',true),'')::uuid $$;

CREATE TABLE public.servicio (id text PRIMARY KEY, activo boolean NOT NULL DEFAULT true);
INSERT INTO public.servicio(id) VALUES ('estructuras'),('obra_civil');

CREATE TABLE public.empresa (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 rut_empresa text NOT NULL UNIQUE,
 razon_social text NOT NULL
);
CREATE TABLE public.cliente (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 nombre text NOT NULL,
 correo text NOT NULL UNIQUE,
 telefono text NOT NULL,
 empresa_id uuid REFERENCES public.empresa(id),
 acepta_correo boolean NOT NULL,
 acepta_datos boolean NOT NULL,
 creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE SEQUENCE public.solicitud_folio_seq START 1;
CREATE TABLE public.solicitud (
 id uuid PRIMARY KEY,
 folio bigint NOT NULL UNIQUE DEFAULT nextval('public.solicitud_folio_seq'),
 cliente_id uuid NOT NULL REFERENCES public.cliente(id),
 servicio_id text NOT NULL REFERENCES public.servicio(id),
 comuna text NOT NULL,
 descripcion text NOT NULL,
 urgente boolean NOT NULL,
 estado text NOT NULL DEFAULT 'nueva',
 orden_compra text,
 centro_costo text,
 acepta_datos_en timestamptz NOT NULL DEFAULT now(),
 prioridad text NOT NULL DEFAULT 'normal'
);
CREATE TABLE public.archivo_solicitud (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 solicitud_id uuid NOT NULL REFERENCES public.solicitud(id) ON DELETE CASCADE,
 nombre_original text,
 ruta_storage text NOT NULL UNIQUE,
 tipo_mime text NOT NULL,
 tamano_bytes int NOT NULL,
 CONSTRAINT tipo_adjunto CHECK (tipo_mime IN ('image/jpeg','image/png','application/pdf')),
 CONSTRAINT archivo_tamano CHECK (tamano_bytes BETWEEN 1 AND 10485760)
);
CREATE TABLE public.notificacion (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 solicitud_id uuid NOT NULL REFERENCES public.solicitud(id),
 tipo text NOT NULL,
 destinatario text NOT NULL,
 estado text NOT NULL DEFAULT 'pendiente',
 respuesta text
);
CREATE TABLE public.solicitud_rate(ip_hash text NOT NULL,creado_en timestamptz NOT NULL DEFAULT now());
CREATE OR REPLACE FUNCTION public.check_and_record_submission(p_ip_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_count int;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_ip_hash));
 SELECT count(*) INTO v_count FROM public.solicitud_rate
 WHERE ip_hash=p_ip_hash AND creado_en>now()-interval '1 hour';
 IF v_count>=5 THEN RETURN false; END IF;
 INSERT INTO public.solicitud_rate(ip_hash) VALUES(p_ip_hash);
 RETURN true;
END $$;

-- La versión v4 real se crea exactamente con el SQL que está bajo prueba.
-- Esta v5 reproduce la firma y la delegación existente en producción.
CREATE OR REPLACE FUNCTION public.create_request_v5(
 p_id uuid, p_nombre text, p_correo text, p_telefono text, p_empresa_rut text,
 p_razon_social text, p_acepta_correo boolean, p_servicio text, p_comuna text,
 p_descripcion text, p_urgente boolean, p_orden_compra text, p_centro_costo text,
 p_archivos jsonb, p_admin_email text, p_prioridad text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE result jsonb;
BEGIN
 IF p_prioridad NOT IN ('normal','urgente','flexible')
   OR p_urgente IS DISTINCT FROM (p_prioridad='urgente')
 THEN RAISE EXCEPTION 'Prioridad inválida'; END IF;
 result=public.create_request_v4(
  p_id,p_nombre,p_correo,p_telefono,p_empresa_rut,p_razon_social,p_acepta_correo,
  p_servicio,p_comuna,p_descripcion,p_urgente,p_orden_compra,p_centro_costo,
  p_archivos,p_admin_email
 );
 UPDATE public.solicitud SET prioridad=p_prioridad WHERE id=p_id;
 RETURN result;
END $$;

CREATE TABLE public.administrador (
 id uuid PRIMARY KEY,
 activo boolean NOT NULL DEFAULT true,
 rol text NOT NULL DEFAULT 'administrador'
);
CREATE TABLE public.cuenta_cliente (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id),
 nombre text NOT NULL
);
CREATE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$ SELECT EXISTS(
 SELECT 1 FROM public.administrador
 WHERE id=auth.uid() AND activo AND rol='administrador'
) $$;

CREATE OR REPLACE FUNCTION public.create_request_v4(p_id uuid, p_nombre text, p_correo text, p_telefono text, p_empresa_rut text, p_razon_social text, p_acepta_correo boolean, p_servicio text, p_comuna text, p_descripcion text, p_urgente boolean, p_orden_compra text, p_centro_costo text, p_archivos jsonb, p_admin_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa uuid;v_cliente uuid;v_folio bigint;v_arch jsonb;
begin
 if length(trim(p_nombre)) not between 2 and 120 or
 p_correo !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or
 length(trim(p_telefono)) not between 8 and 22 or length(trim(p_comuna)) not between 2 and 80 or
 length(trim(p_descripcion)) not between 10 and 4000 or
 p_servicio not in (select id from public.servicio where activo) or
 p_archivos is null or jsonb_typeof(p_archivos)<>'array' or jsonb_array_length(p_archivos)>3
 then raise exception 'Solicitud inválida'; end if;
 if (p_empresa_rut is not null)<>(p_razon_social is not null) then raise exception 'Empresa incompleta';end if;
 if p_empresa_rut is not null then
 if p_empresa_rut !~ '^[0-9]{7,8}-[0-9K]$' or length(trim(p_razon_social))<2 then raise exception 'Empresa inválida';end if;
 insert into public.empresa(rut_empresa,razon_social) values(p_empresa_rut,p_razon_social)
 on conflict(rut_empresa) do update set razon_social=excluded.razon_social returning id into v_empresa;
 end if;
 insert into public.cliente(nombre,correo,telefono,empresa_id,acepta_correo,acepta_datos)
 values(trim(p_nombre),lower(trim(p_correo)),trim(p_telefono),v_empresa,p_acepta_correo,true)
 on conflict(correo) do update set nombre=excluded.nombre,telefono=excluded.telefono,empresa_id=excluded.empresa_id,
 acepta_correo=excluded.acepta_correo,acepta_datos=true returning id into v_cliente;
 insert into public.solicitud(id,cliente_id,servicio_id,comuna,descripcion,urgente,estado,orden_compra,centro_costo,acepta_datos_en)
 values(p_id,v_cliente,p_servicio,trim(p_comuna),trim(p_descripcion),p_urgente,'nueva',
 nullif(trim(coalesce(p_orden_compra,'')),''),nullif(trim(coalesce(p_centro_costo,'')),''),now())
 returning folio into v_folio;
 for v_arch in select value from jsonb_array_elements(p_archivos) loop
  if (v_arch->>'tamano_bytes')::int not between 1 and 10485760 or
  v_arch->>'tipo_mime' not in ('image/jpeg','image/png','application/pdf') or
  length(v_arch->>'ruta_storage')<10 then raise exception 'Adjunto inválido';end if;
  insert into public.archivo_solicitud(solicitud_id,nombre_original,ruta_storage,tipo_mime,tamano_bytes)
  values(p_id,left(v_arch->>'nombre_original',200),v_arch->>'ruta_storage',v_arch->>'tipo_mime',(v_arch->>'tamano_bytes')::int);
 end loop;
 if p_acepta_correo then insert into public.notificacion(solicitud_id,tipo,destinatario) values(p_id,'confirmacion',lower(trim(p_correo)));end if;
 if p_urgente then
 insert into public.notificacion(solicitud_id,tipo,destinatario,estado,respuesta)
 values(p_id,'urgente',coalesce(nullif(lower(trim(p_admin_email)),''),'configurar@invalid.invalid'),
 case when nullif(trim(p_admin_email),'') is null then 'fallida' else 'pendiente' end,
 case when nullif(trim(p_admin_email),'') is null then 'ADMIN_EMAIL sin configurar' else null end);
 end if;
 return jsonb_build_object('id',p_id,'folio',v_folio);
end $function$;

REVOKE ALL ON FUNCTION public.create_request_v5(uuid,text,text,text,text,text,boolean,text,text,text,boolean,text,text,jsonb,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_request_v5(uuid,text,text,text,text,text,boolean,text,text,text,boolean,text,text,jsonb,text,text) TO service_role;
