-- Congelar datos por solicitud. La copia de históricos no reconstruye valores perdidos.
BEGIN;
ALTER TABLE public.solicitud ADD COLUMN IF NOT EXISTS contacto_nombre text,
 ADD COLUMN IF NOT EXISTS contacto_correo text,
 ADD COLUMN IF NOT EXISTS contacto_telefono text,
 ADD COLUMN IF NOT EXISTS empresa_rut_enviada text,
 ADD COLUMN IF NOT EXISTS empresa_razon_social_enviada text,
 ADD COLUMN IF NOT EXISTS contacto_origen text;
UPDATE public.solicitud s
 SET contacto_nombre=c.nombre,contacto_correo=c.correo,contacto_telefono=c.telefono,
 empresa_rut_enviada=e.rut_empresa,empresa_razon_social_enviada=e.razon_social,
 contacto_origen='historico'
 FROM public.cliente c LEFT JOIN public.empresa e ON e.id=c.empresa_id
 WHERE s.cliente_id=c.id AND s.contacto_origen IS NULL;
CREATE OR REPLACE FUNCTION public.sefel_proteger_contacto_solicitud()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF ROW(NEW.cliente_id,NEW.contacto_nombre,NEW.contacto_correo,NEW.contacto_telefono,NEW.empresa_rut_enviada,NEW.empresa_razon_social_enviada,NEW.contacto_origen)
 IS DISTINCT FROM ROW(OLD.cliente_id,OLD.contacto_nombre,OLD.contacto_correo,OLD.contacto_telefono,OLD.empresa_rut_enviada,OLD.empresa_razon_social_enviada,OLD.contacto_origen)
 THEN RAISE EXCEPTION 'Los datos de contacto originales son inmutables' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.sefel_proteger_contacto_solicitud() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS sefel_contacto_solicitud_inmutable ON public.solicitud;
CREATE TRIGGER sefel_contacto_solicitud_inmutable BEFORE UPDATE ON public.solicitud
 FOR EACH ROW EXECUTE FUNCTION public.sefel_proteger_contacto_solicitud();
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
 insert into public.solicitud(id,cliente_id,servicio_id,comuna,descripcion,urgente,estado,orden_compra,centro_costo,acepta_datos_en,contacto_nombre,contacto_correo,contacto_telefono,empresa_rut_enviada,empresa_razon_social_enviada,contacto_origen)
 values(p_id,v_cliente,p_servicio,trim(p_comuna),trim(p_descripcion),p_urgente,'nueva',
 nullif(trim(coalesce(p_orden_compra,'')),''),nullif(trim(coalesce(p_centro_costo,'')),''),now(),trim(p_nombre),lower(trim(p_correo)),trim(p_telefono),p_empresa_rut,p_razon_social,'original')
 returning folio into v_folio;
 for v_arch in select value from jsonb_array_elements(p_archivos) loop
  if (v_arch->>'tamano_bytes')::int not between 1 and 10485760 or
  v_arch->>'tipo_mime' not in ('image/jpeg','image/png','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document') or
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
REVOKE ALL ON FUNCTION public.create_request_v4(uuid,text,text,text,text,text,boolean,text,text,text,boolean,text,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_request_v4(uuid,text,text,text,text,text,boolean,text,text,text,boolean,text,text,jsonb,text) TO service_role;

COMMIT;
