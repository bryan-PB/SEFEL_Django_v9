-- PROPUESTA PARA STAGING. NO EJECUTADO EN PRODUCCIÓN.
-- Generar migración formal con la CLI vigente de Supabase después de revisar este SQL.
-- Solo Edge Functions con service_role invocarán estas RPC. Visitantes nunca consultan la tabla.

begin;

create schema if not exists sefel_private;
revoke all on schema sefel_private from public, anon, authenticated;

create table if not exists sefel_private.quote_email_challenge (
  id uuid primary key,
  email_hash text not null check (email_hash ~ '^[a-f0-9]{64}$'),
  ip_hash text not null check (ip_hash ~ '^[a-f0-9]{64}$'),
  code_hash text not null check (code_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '10 minutes'),
  attempts smallint not null default 0 check (attempts between 0 and 5),
  prechecks smallint not null default 0 check (prechecks between 0 and 3),
  submission_id uuid,
  consumed_at timestamptz
);
alter table sefel_private.quote_email_challenge enable row level security;
revoke all on sefel_private.quote_email_challenge from public, anon, authenticated;
create index if not exists sefel_quote_otp_ip_created
 on sefel_private.quote_email_challenge(ip_hash,created_at desc);
create index if not exists sefel_quote_otp_email_created
 on sefel_private.quote_email_challenge(email_hash,created_at desc);

create or replace function public.sefel_quote_email_start(
 p_id uuid,p_email_hash text,p_ip_hash text,p_code_hash text
) returns boolean
language plpgsql volatile security definer set search_path=''
as $fn$
declare
  v_ip_count integer;
  v_email_count integer;
begin
  if p_id is null or p_email_hash !~ '^[a-f0-9]{64}$'
     or p_ip_hash !~ '^[a-f0-9]{64}$'
     or p_code_hash !~ '^[a-f0-9]{64}$' then return false; end if;
  -- Serializar intentos simultáneos del mismo IP y correo.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('otp_ip_'||p_ip_hash,1));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('otp_mail_'||p_email_hash,2));
  select count(*) into v_ip_count from sefel_private.quote_email_challenge
   where ip_hash=p_ip_hash and created_at>now()-interval '15 minutes';
  select count(*) into v_email_count from sefel_private.quote_email_challenge
   where email_hash=p_email_hash and created_at>now()-interval '15 minutes';
  if v_ip_count>=3 or v_email_count>=3 then return false; end if;
  insert into sefel_private.quote_email_challenge(id,email_hash,ip_hash,code_hash)
  values(p_id,p_email_hash,p_ip_hash,p_code_hash);
  return true;
exception when unique_violation then return false;
end;
$fn$;

-- Comprobar el código ANTES de subir adjuntos privados.
-- Atar el desafío a un único identificador de cotización para que un código
-- válido no se pueda aprovechar para subir archivos de múltiples solicitudes.
-- Máximo tres comprobaciones correctas (para reintentos por errores de red/Storage).
CREATE OR REPLACE FUNCTION public.sefel_quote_email_precheck(
 p_id uuid,p_email_hash text,p_code_hash text,p_quote_id uuid
) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO ''
AS $fn$
DECLARE row_data sefel_private.quote_email_challenge%rowtype;
BEGIN
 IF p_id IS NULL OR p_quote_id IS NULL
   OR p_email_hash !~ '^[a-f0-9]{64}
-- El bloqueo por fila evita dos confirmaciones de un mismo desafío en paralelo.
create or replace function public.sefel_quote_email_consume(
 p_id uuid,p_email_hash text,p_code_hash text,p_rate_hash text
) returns text
language plpgsql volatile security definer set search_path=''
as $fn$
declare row_data sefel_private.quote_email_challenge%rowtype;
begin
  if p_id is null or p_email_hash !~ '^[a-f0-9]{64}$'
     or p_code_hash !~ '^[a-f0-9]{64}$'
     or p_rate_hash !~ '^[a-f0-9]{64}$' then return 'invalid'; end if;
  select * into row_data from sefel_private.quote_email_challenge
    where id=p_id and email_hash=p_email_hash for update;
  if not found or row_data.consumed_at is not null
     or row_data.expires_at<=now() or row_data.attempts>=5
     then return 'invalid'; end if;
  if row_data.code_hash<>p_code_hash then
    update sefel_private.quote_email_challenge
      set attempts=attempts+1 where id=p_id;
    return 'invalid';
  end if;
  -- Este control SOLO se ejecuta con el código correcto.
  -- Por tanto, cinco errores al ingresar el código no cuentan como cinco solicitudes.
  if not public.check_and_record_submission(p_rate_hash) then
    return 'rate_limited';
  end if;
  update sefel_private.quote_email_challenge
    set consumed_at=now(), attempts=attempts+1 where id=p_id;
  return 'verified';
end;
$fn$;

create or replace function public.sefel_quote_email_cancel(p_id uuid)
returns void language plpgsql volatile security definer set search_path=''
as $fn$
begin
  -- Conservar el desafío inutilizado para que un fallo de Gmail no permita
  -- omitir el límite de intentos mediante envíos repetidos.
  update sefel_private.quote_email_challenge
   set consumed_at=now()
   where id=p_id and consumed_at is null;
end;
$fn$;

revoke all on function public.sefel_quote_email_start(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.sefel_quote_email_precheck(uuid,text,text,uuid) from public, anon, authenticated;
revoke all on function public.sefel_quote_email_consume(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.sefel_quote_email_cancel(uuid) from public, anon, authenticated;
grant execute on function public.sefel_quote_email_start(uuid,text,text,text) to service_role;
grant execute on function public.sefel_quote_email_precheck(uuid,text,text,uuid) to service_role;
grant execute on function public.sefel_quote_email_consume(uuid,text,text,text) to service_role;
grant execute on function public.sefel_quote_email_cancel(uuid) to service_role;

commit;

-- Pruebas obligatorias en staging:
-- 1. anon/authenticated carecen de EXECUTE; service_role sí.
-- 2. Máximo tres desafíos por IP y por correo en 15 minutos, incluso con fallo SMTP o concurrencia.
-- 3. Código incorrecto suma intentos pero NO consume cuota de solicitudes. Bloquea tras cinco y caduca en diez minutos.
-- 4. Un código válido cuenta como envío autorizado UNA vez y se consume exactamente una vez; no crea auth.users.
-- 5. Tabla del esquema sefel_private no está expuesta en Data API ni tiene RLS permisivo.
-- 6. Retención: programar limpieza periódica de filas >24 h antes de habilitar en producción.

   OR p_code_hash !~ '^[a-f0-9]{64}
-- El bloqueo por fila evita dos confirmaciones de un mismo desafío en paralelo.
create or replace function public.sefel_quote_email_consume(
 p_id uuid,p_email_hash text,p_code_hash text,p_rate_hash text
) returns text
language plpgsql volatile security definer set search_path=''
as $fn$
declare row_data sefel_private.quote_email_challenge%rowtype;
begin
  if p_id is null or p_email_hash !~ '^[a-f0-9]{64}$'
     or p_code_hash !~ '^[a-f0-9]{64}$'
     or p_rate_hash !~ '^[a-f0-9]{64}$' then return 'invalid'; end if;
  select * into row_data from sefel_private.quote_email_challenge
    where id=p_id and email_hash=p_email_hash for update;
  if not found or row_data.consumed_at is not null
     or row_data.expires_at<=now() or row_data.attempts>=5
     then return 'invalid'; end if;
  if row_data.code_hash<>p_code_hash then
    update sefel_private.quote_email_challenge
      set attempts=attempts+1 where id=p_id;
    return 'invalid';
  end if;
  -- Este control SOLO se ejecuta con el código correcto.
  -- Por tanto, cinco errores al ingresar el código no cuentan como cinco solicitudes.
  if not public.check_and_record_submission(p_rate_hash) then
    return 'rate_limited';
  end if;
  update sefel_private.quote_email_challenge
    set consumed_at=now(), attempts=attempts+1 where id=p_id;
  return 'verified';
end;
$fn$;

create or replace function public.sefel_quote_email_cancel(p_id uuid)
returns void language plpgsql volatile security definer set search_path=''
as $fn$
begin
  -- Conservar el desafío inutilizado para que un fallo de Gmail no permita
  -- omitir el límite de intentos mediante envíos repetidos.
  update sefel_private.quote_email_challenge
   set consumed_at=now()
   where id=p_id and consumed_at is null;
end;
$fn$;

revoke all on function public.sefel_quote_email_start(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.sefel_quote_email_consume(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.sefel_quote_email_cancel(uuid) from public, anon, authenticated;
grant execute on function public.sefel_quote_email_start(uuid,text,text,text) to service_role;
grant execute on function public.sefel_quote_email_consume(uuid,text,text,text) to service_role;
grant execute on function public.sefel_quote_email_cancel(uuid) to service_role;

commit;

-- Pruebas obligatorias en staging:
-- 1. anon/authenticated carecen de EXECUTE; service_role sí.
-- 2. Máximo tres desafíos por IP y por correo en 15 minutos, incluso con fallo SMTP o concurrencia.
-- 3. Código incorrecto suma intentos pero NO consume cuota de solicitudes. Bloquea tras cinco y caduca en diez minutos.
-- 4. Un código válido cuenta como envío autorizado UNA vez y se consume exactamente una vez; no crea auth.users.
-- 5. Tabla del esquema sefel_private no está expuesta en Data API ni tiene RLS permisivo.
-- 6. Retención: programar limpieza periódica de filas >24 h antes de habilitar en producción.
 THEN RETURN 'invalid'; END IF;
 SELECT * INTO row_data FROM sefel_private.quote_email_challenge
  WHERE id=p_id AND email_hash=p_email_hash FOR UPDATE;
 IF NOT FOUND OR row_data.consumed_at IS NOT NULL
   OR row_data.expires_at<=now() OR row_data.attempts>=5
   OR row_data.prechecks>=3 THEN RETURN 'invalid'; END IF;
 IF row_data.submission_id IS NOT NULL AND row_data.submission_id<>p_quote_id
 THEN RETURN 'invalid'; END IF;
 IF row_data.code_hash<>p_code_hash THEN
   UPDATE sefel_private.quote_email_challenge
   SET attempts=attempts+1 WHERE id=p_id;
   RETURN 'invalid';
 END IF;
 UPDATE sefel_private.quote_email_challenge
 SET submission_id=coalesce(submission_id,p_quote_id),
     prechecks=prechecks+1
 WHERE id=p_id;
 RETURN 'valid';
END;
$fn$;

-- Solo una verificación acertada consume la cuota de envío de cotizaciones.
-- El bloqueo por fila evita dos confirmaciones de un mismo desafío en paralelo.
create or replace function public.sefel_quote_email_consume(
 p_id uuid,p_email_hash text,p_code_hash text,p_rate_hash text
) returns text
language plpgsql volatile security definer set search_path=''
as $fn$
declare row_data sefel_private.quote_email_challenge%rowtype;
begin
  if p_id is null or p_email_hash !~ '^[a-f0-9]{64}$'
     or p_code_hash !~ '^[a-f0-9]{64}$'
     or p_rate_hash !~ '^[a-f0-9]{64}$' then return 'invalid'; end if;
  select * into row_data from sefel_private.quote_email_challenge
    where id=p_id and email_hash=p_email_hash for update;
  if not found or row_data.consumed_at is not null
     or row_data.expires_at<=now() or row_data.attempts>=5
     then return 'invalid'; end if;
  if row_data.code_hash<>p_code_hash then
    update sefel_private.quote_email_challenge
      set attempts=attempts+1 where id=p_id;
    return 'invalid';
  end if;
  -- Este control SOLO se ejecuta con el código correcto.
  -- Por tanto, cinco errores al ingresar el código no cuentan como cinco solicitudes.
  if not public.check_and_record_submission(p_rate_hash) then
    return 'rate_limited';
  end if;
  update sefel_private.quote_email_challenge
    set consumed_at=now(), attempts=attempts+1 where id=p_id;
  return 'verified';
end;
$fn$;

create or replace function public.sefel_quote_email_cancel(p_id uuid)
returns void language plpgsql volatile security definer set search_path=''
as $fn$
begin
  -- Conservar el desafío inutilizado para que un fallo de Gmail no permita
  -- omitir el límite de intentos mediante envíos repetidos.
  update sefel_private.quote_email_challenge
   set consumed_at=now()
   where id=p_id and consumed_at is null;
end;
$fn$;

revoke all on function public.sefel_quote_email_start(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.sefel_quote_email_consume(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.sefel_quote_email_cancel(uuid) from public, anon, authenticated;
grant execute on function public.sefel_quote_email_start(uuid,text,text,text) to service_role;
grant execute on function public.sefel_quote_email_consume(uuid,text,text,text) to service_role;
grant execute on function public.sefel_quote_email_cancel(uuid) to service_role;

commit;

-- Pruebas obligatorias en staging:
-- 1. anon/authenticated carecen de EXECUTE; service_role sí.
-- 2. Máximo tres desafíos por IP y por correo en 15 minutos, incluso con fallo SMTP o concurrencia.
-- 3. Código incorrecto suma intentos pero NO consume cuota de solicitudes. Bloquea tras cinco y caduca en diez minutos.
-- 4. Un código válido cuenta como envío autorizado UNA vez y se consume exactamente una vez; no crea auth.users.
-- 5. Tabla del esquema sefel_private no está expuesta en Data API ni tiene RLS permisivo.
-- 6. Retención: programar limpieza periódica de filas >24 h antes de habilitar en producción.

-- Prueba adicional: código incorrecto no debe provocar subidas a Storage; las
-- comprobaciones correctas quedan ligadas a submission_id y limitadas a tres.
