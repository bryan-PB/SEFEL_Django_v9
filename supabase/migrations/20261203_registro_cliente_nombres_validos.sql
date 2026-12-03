-- SEFEL: reforzar solo el formato de nombres de cuentas de cliente.
-- No cambia usuarios, solicitudes, fichas de cotización, roles ni otras tablas.
-- Rechaza entradas como "jjjjjj", "Jjjjj Jjjj", "asdfgh Pérez" y números,
-- conservando nombres como "María José O'Neill" y "Ana María".

BEGIN;
ALTER TABLE public.cuenta_cliente
 DROP CONSTRAINT IF EXISTS cuenta_cliente_nombre_valido;
ALTER TABLE public.cuenta_cliente
 ADD CONSTRAINT cuenta_cliente_nombre_valido CHECK (
   char_length(btrim(nombre)) BETWEEN 5 AND 120
   AND nombre = btrim(nombre)
   AND nombre ~ '^[[:alpha:]][[:alpha:] .''’-]+[[:alpha:]]$'
   AND nombre ~ '[[:alpha:]]+[[:space:]]+[[:alpha:]]+'
   AND nombre !~* '([[:alpha:]])\1{3,}'
   AND nombre !~* '(asdf|qwer|zxcv|sdfgh|hjkl|lorem)'
 );
COMMIT;
