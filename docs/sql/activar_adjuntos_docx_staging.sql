-- SEFEL: ampliar Word DOCX en almacenamiento y en el registro transaccional.
-- NO APLICADO A PRODUCCIÓN. Revisar e incorporar en una migración oficial, probada en staging.
begin;
alter table public.archivo_solicitud drop constraint if exists tipo_adjunto;
alter table public.archivo_solicitud add constraint tipo_adjunto
 check (tipo_mime in ('image/jpeg','image/png','application/pdf',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));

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
  v_arch->>'tipo_mime' not in ('image/jpeg','image/png','application/pdf',
   'application/vnd.openxmlformats-officedocument.wordprocessingml.document') or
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
end $function$

;
commit;

-- Verificar tras aplicar en staging:
-- 1. pg_get_constraintdef: la restricción tipo_adjunto admite el MIME DOCX correcto.
-- 2. pg_get_functiondef(create_request_v4): el filtro del array p_archivos admite DOCX.
-- 3. Intentar PDF, imagen JPEG y DOCX con archivos válidos en cotizaciones de prueba.
-- 4. Un .doc renombrado no se admite: extensión, firma y estructura se verifican en Edge.
-- 5. No cambiar p_servicio, estados, roles, notificaciones ni acceso a los adjuntos.
