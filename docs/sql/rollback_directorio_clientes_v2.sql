-- SEFEL · REVERSIÓN MANUAL DEL DIRECTORIO V2
-- NO EJECUTAR salvo que la RPC V2 cause un problema.
-- Aplicar como migración nueva, tras verificar el impacto y conservar un registro.
-- Solo elimina la función; no toca auth.users, cuenta_cliente, solicitud ni Storage.
-- La interfaz nueva usa fallback a list_registered_clients al recibir PGRST202.
BEGIN;
DROP FUNCTION IF EXISTS public.list_registered_clients_v2(text,integer,integer);
COMMIT;
-- La migración original permanecerá en el historial de Supabase.
-- No usar para borrar registros de Auth ni perfiles de clientes.
