-- SEFEL: ampliar Word DOCX en almacenamiento y en el registro transaccional.
-- NO APLICADO A PRODUCCIÓN. Revisar e incorporar en una migración oficial, probada en staging.
begin;
alter table public.archivo_solicitud drop constraint if exists tipo_adjunto;
alter table public.archivo_solicitud add constraint tipo_adjunto
 check (tipo_mime in ('image/jpeg','image/png','application/pdf',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));

-- Guardar los datos tal como fueron enviados EN CADA SOLICITUD.
-- Históricos: copiado de la ficha actual (no se pueden recuperar valores anteriores).
ALTER TABLE public.solicitud
 ADD COLUMN IF NOT EXISTS contacto_nombre text,
 ADD COLUMN IF NOT EXISTS contacto_correo text,
 ADD COLUMN IF NOT EXISTS contacto_telefono text,
 ADD COLUMN IF NOT EXISTS empresa_rut_enviada text,
 ADD COLUMN IF NOT EXISTS empresa_razon_social_enviada text;

UPDATE public.solicitud s
SET contacto_nombre=coalesce(s.contacto_nombre,c.nombre),
    contacto_correo=coalesce(s.contacto_correo,c.correo),
    contacto_telefono=coalesce(s.contacto_telefono,c.telefono),
    empresa_rut_enviada=coalesce(s.empresa_rut_enviada,e.rut_empresa),
    empresa_razon_social_enviada=coalesce(s.empresa_razon_social_enviada,e.razon_social)
FROM public.cliente c
LEFT JOIN public.empresa e ON e.id=c.empresa_id
WHERE s.cliente_id=c.id
  AND (s.contacto_nombre IS NULL OR s.contacto_correo IS NULL
       OR s.contacto_telefono IS NULL);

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
 on conflict(rut_empresa) do nothing returning id into v_empresa;
 if v_empresa is null then select id into v_empresa
   from public.empresa where rut_empresa=p_empresa_rut; end if;
 end if;
 insert into public.cliente(nombre,correo,telefono,empresa_id,acepta_correo,acepta_datos)
 values(trim(p_nombre),lower(trim(p_correo)),trim(p_telefono),v_empresa,p_acepta_correo,true)
 on conflict(correo) do nothing returning id into v_cliente;
 if v_cliente is null then select id into v_cliente
   from public.cliente where correo=lower(trim(p_correo)); end if;
 insert into public.solicitud(id,cliente_id,servicio_id,comuna,descripcion,urgente,estado,orden_compra,centro_costo,acepta_datos_en,
 contacto_nombre,contacto_correo,contacto_telefono,empresa_rut_enviada,empresa_razon_social_enviada)
 values(p_id,v_cliente,p_servicio,trim(p_comuna),trim(p_descripcion),p_urgente,'nueva',
 nullif(trim(coalesce(p_orden_compra,'')),''),nullif(trim(coalesce(p_centro_costo,'')),''),now(),
 trim(p_nombre),lower(trim(p_correo)),trim(p_telefono),p_empresa_rut,p_razon_social)
 returning folio into v_folio;
 for v_arch in select value from jsonb_array_elements(p_archivos) loop
  if (v_arch->>'tamano_bytes')::int not between 1 and 10485760 or
  v_arch->>'tipo_mime' not in ('image/jpeg','image/png','application/pdf',
   'application/vnd.openxmlformats-officedocument.wordprocessingml.document') or
  (v_arch->>'ruta_storage') !~ (
   '^solicitudes/' || p_id::text ||
   '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf|docx)$'
  ) then raise exception 'Adjunto inválido o asociado a otra solicitud';end if;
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
end $function$

;
commit;

-- Verificar tras aplicar en staging:
-- 1. pg_get_constraintdef: la restricción tipo_adjunto admite el MIME DOCX correcto.
-- 2. pg_get_functiondef(create_request_v4): el filtro del array p_archivos admite DOCX.
-- 3. Intentar PDF, imagen JPEG y DOCX con archivos válidos en cotizaciones de prueba.
-- 4. Un .doc renombrado no se admite: extensión, firma y estructura se verifican en Edge.
-- 5. No cambiar p_servicio, estados, roles, notificaciones ni acceso a los adjuntos.

-- Históricos: el backfill refleja el estado ACTUAL de cliente/empresa; no reconstruye
-- nombres ni teléfonos anteriores que ya hubieran sido sobrescritos.
-- Nuevas solicitudes sí conservan una instantánea del formulario original.
-- Validar en staging solicitudes repetidas con el mismo correo y datos diferentes.

  ) then raise exception 'Adjunto inválido o asociado a otra solicitud';end if;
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
end $function$

;
commit;

-- Verificar tras aplicar en staging:
-- 1. pg_get_constraintdef: la restricción tipo_adjunto admite el MIME DOCX correcto.
-- 2. pg_get_functiondef(create_request_v4): el filtro del array p_archivos admite DOCX.
-- 3. Intentar PDF, imagen JPEG y DOCX con archivos válidos en cotizaciones de prueba.
-- 4. Un .doc renombrado no se admite: extensión, firma y estructura se verifican en Edge.
-- 5. No cambiar p_servicio, estados, roles, notificaciones ni acceso a los adjuntos.

-- Históricos: el backfill refleja el estado ACTUAL de cliente/empresa; no reconstruye
-- nombres ni teléfonos anteriores que ya hubieran sido sobrescritos.
-- Nuevas solicitudes sí conservan una instantánea del formulario original.
-- Validar en staging solicitudes repetidas con el mismo correo y datos diferentes.
