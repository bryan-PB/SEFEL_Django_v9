#!/usr/bin/env bash
set -euo pipefail

# Prueba de concurrencia sobre la instancia PostgreSQL efímera de GitHub Actions.
# Dos peticiones intentan crear la misma cotización exactamente al mismo tiempo.
sql_file="$(mktemp)"
a="$(mktemp)"
b="$(mktemp)"
trap 'rm -f "$sql_file" "$a" "$b"' EXIT

cat > "$sql_file" <<'SQL'
\set ON_ERROR_STOP on
SET ROLE service_role;
SELECT public.sefel_quote_request_once(
 '99999999-9999-4999-8999-999999999999'::uuid,
 repeat('f',64),
 '{
 "nombre":"Carolina Soto",
 "correo":"carolina@ejemplo.test",
 "telefono":"912345678",
 "empresa_rut":null,
 "razon_social":null,
 "acepta_correo":true,
 "servicio":"estructuras",
 "comuna":"Concepción",
 "descripcion":"Necesito inspección y mantención de una estructura de acero existente.",
 "urgente":false,
 "orden_compra":null,
 "centro_costo":null,
 "archivos":[],
 "admin_email":null,
 "prioridad":"normal"
 }'::jsonb
);
SQL

psql -A -t -f "$sql_file" > "$a" &
pid_a=$!
psql -A -t -f "$sql_file" > "$b" &
pid_b=$!
wait "$pid_a"
wait "$pid_b"

echo 'Respuesta de cotización concurrente A:'
cat "$a"
echo 'Respuesta de cotización concurrente B:'
cat "$b"

# Una petición debe crear y la otra devolver replayed true; ambas el mismo folio.
if ! grep -q '"replayed": false' "$a" "$b"; then
 echo 'Error: ninguna petición creó un folio original' >&2; exit 1
fi
if ! grep -q '"replayed": true' "$a" "$b"; then
 echo 'Error: la segunda petición no recuperó el comprobante' >&2; exit 1
fi

count=$(psql -At -c "SELECT count(*) FROM public.solicitud WHERE id='99999999-9999-4999-8999-999999999999'")
notif=$(psql -At -c "SELECT count(*) FROM public.notificacion WHERE solicitud_id='99999999-9999-4999-8999-999999999999'")
if [[ "$count" != "1" || "$notif" != "1" ]]; then
 echo "Duplicación: solicitudes=$count notificaciones=$notif" >&2; exit 1
fi

echo 'CONCURRENCIA OK: una cotización y una notificación, dos respuestas exitosas'
