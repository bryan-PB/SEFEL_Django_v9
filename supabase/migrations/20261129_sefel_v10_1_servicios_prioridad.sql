-- SEFEL v10.1: ejecutar SOLO después de respaldar y verificar en staging.
-- NO modifica datos existentes: prioridad normal por defecto; servicios con descripción.
alter table public.servicio add column if not exists descripcion text not null default '';
update public.servicio set descripcion=case id
 when 'estructuras' then 'Fabricación y montaje de estructuras metálicas según especificaciones técnicas.'
 when 'fabricacion' then 'Fabricación de piezas y componentes industriales a medida.'
 when 'obra_civil' then 'Soluciones constructivas y ejecución de obras civiles.'
 when 'mantencion' then 'Mantenciones y reparaciones de infraestructura industrial.'
 when 'otro' then 'Otros servicios de ingeniería y construcción sujetos a evaluación.'
 else descripcion end
where btrim(descripcion)='';
-- Restricciones mínimas en base: complementan, no reemplazan, la validación de Python/JS.
alter table public.servicio drop constraint if exists servicio_contenido_valido_check;
alter table public.servicio add constraint servicio_contenido_valido_check check (
 char_length(btrim(nombre)) between 4 and 70 and char_length(btrim(descripcion)) between 20 and 200
 and nombre ~ '[[:alpha:]]{4}'
);
alter table public.solicitud add column if not exists prioridad text not null default 'normal';
alter table public.solicitud drop constraint if exists solicitud_prioridad_check;
alter table public.solicitud add constraint solicitud_prioridad_check check (prioridad in ('normal','urgente','flexible'));
-- Evita servicios con el mismo nombre en el catálogo y proyectos idénticos de un mismo cliente.
-- Revisar duplicados existentes antes de ejecutar en producción.
create unique index if not exists servicio_nombre_activo_unico on public.servicio (lower(btrim(nombre))) where activo;
create unique index if not exists proyecto_identidad_unica
  on public.proyecto (lower(btrim(nombre)),lower(btrim(comuna)),coalesce(cliente_id::text,'sin-cliente'));
grant select on public.servicio to anon,authenticated;
grant insert,update on public.servicio to authenticated;
create policy servicio_admin_consultar on public.servicio for select to authenticated using ((select public.is_staff()));
create policy servicio_admin_insertar on public.servicio for insert to authenticated with check ((select public.is_admin()));
create policy servicio_admin_editar on public.servicio for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
-- No se implementa borrado irreversible de servicios que puedan tener solicitudes históricas.
-- Al cambiar disponibilidad se usa activo=false.
create or replace function public.create_request_v5(
 p_id uuid,p_nombre text,p_correo text,p_telefono text,p_empresa_rut text,
 p_razon_social text,p_acepta_correo boolean,p_servicio text,p_comuna text,
 p_descripcion text,p_urgente boolean,p_orden_compra text,p_centro_costo text,
 p_archivos jsonb,p_admin_email text,p_prioridad text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare resultado jsonb;
begin
 if p_prioridad not in ('normal','urgente','flexible') or (p_urgente is distinct from (p_prioridad='urgente'))
 then raise exception 'Prioridad inválida'; end if;
 resultado=public.create_request_v4(p_id,p_nombre,p_correo,p_telefono,p_empresa_rut,
  p_razon_social,p_acepta_correo,p_servicio,p_comuna,p_descripcion,p_urgente,
  p_orden_compra,p_centro_costo,p_archivos,p_admin_email);
 update public.solicitud set prioridad=p_prioridad where id=p_id;
 return resultado;
end $$;
revoke all on function public.create_request_v5(uuid,text,text,text,text,text,boolean,text,text,text,boolean,text,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.create_request_v5(uuid,text,text,text,text,text,boolean,text,text,text,boolean,text,text,jsonb,text,text) to service_role;
