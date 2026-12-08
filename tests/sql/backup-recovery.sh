#!/usr/bin/env bash
set -euo pipefail
umask 077
# Solo servicios efímeros locales del runner. No admite URL de producción.
export PGHOST=127.0.0.1 PGUSER=postgres PGPASSWORD=postgres PGDATABASE=sefel_qa
unset PGSERVICE PGSERVICEFILE PGOPTIONS
# Ubuntu puede seleccionar clientes PostgreSQL más recientes que el servidor.
# Usar exactamente la versión 16 del contenedor, con conexión local.
# pg_dump/pg_restore por stdin/stdout conservan el archivo privado en el runner.
pg16() {
 docker run --rm -i --network host -e PGHOST=127.0.0.1 -e PGUSER=postgres -e PGPASSWORD=postgres -e PGDATABASE=sefel_qa postgres:16 "$@"
}
pg16 pg_dump --version
pg16 pg_restore --version
src() { psql -X -v ON_ERROR_STOP=1 -p 5432 "$@"; }
dst() { psql -X -v ON_ERROR_STOP=1 -p 5433 "$@"; }
work="$(mktemp -d)"
chmod 700 "$work"
trap 'rm -rf -- "$work"' EXIT
mkdir -p evidencia-recuperacion
report=evidencia-recuperacion/resultado.txt
exec > >(tee "$report") 2>&1
echo "Commit: $(git rev-parse HEAD)"
echo "UTC: $(date -u +%FT%TZ)"
echo "Origen: PostgreSQL 16 QA localhost:5432/sefel_qa"
echo "Destino: PostgreSQL 16 QA independiente localhost:5433/sefel_qa"
src -f tests/sql/receipt-fixture.sql
src -f docs/sql/docx_cotizaciones_aislado.sql
src -f docs/sql/contactos_historicos_aislado.sql
src -f tests/sql/backup-seed.sql
src -f tests/sql/backup-verify.sql
echo 'CP-17: Generar y verificar respaldo'
pg16 pg_dump -p 5432 --format=custom > "$work/sefel-qa.dump"
test -s "$work/sefel-qa.dump"
test "$(stat -c %a "$work/sefel-qa.dump")" = 600
echo "Permisos del directorio: $(stat -c %a "$work")"
echo "Permisos del respaldo: $(stat -c %a "$work/sefel-qa.dump")"
echo "Tamaño bytes: $(stat -c %s "$work/sefel-qa.dump")"
(cd "$work"; sha256sum sefel-qa.dump > sefel-qa.sha256; cat sefel-qa.sha256; sha256sum -c sefel-qa.sha256)
pg16 pg_restore --list < "$work/sefel-qa.dump" > "$work/contenido.txt"
grep -q 'TABLE DATA public solicitud' "$work/contenido.txt"
echo 'CP-17 PASS: respaldo lógico no vacío, catálogo legible, permisos privados y SHA-256 comprobado.'
echo 'CP-18: Restaurar en destino independiente vacío'
test "$(dst -Atc "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','auth')")" = 0
dst -c 'CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;'
(cd "$work"; sha256sum -c sefel-qa.sha256)
pg16 pg_restore -p 5433 --dbname=sefel_qa --exit-on-error --single-transaction < "$work/sefel-qa.dump"
dst -f tests/sql/backup-verify.sql
# Compara el contenido completo de todas las filas de estas tablas, no solo conteos.
for table in auth.users public.cuenta_cliente public.cliente public.solicitud public.archivo_solicitud public.historial_estado public.administrador; do
 query="SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb) FROM $table t"
 src -Atc "$query" > "$work/source.json"
 dst -Atc "$query" > "$work/dest.json"
 cmp "$work/source.json" "$work/dest.json"
 echo "Contenido idéntico: $table"
done
test "$(src -Atc 'SELECT last_value||chr(58)||is_called FROM public.solicitud_folio_seq')" = "$(dst -Atc 'SELECT last_value||chr(58)||is_called FROM public.solicitud_folio_seq')"
echo 'Secuencia de folios conservada.'
echo 'CP-18 PASS: restauración sin errores, contenido idéntico y permisos verificados.'
echo 'Alcance: esquema QA representativo; metadatos de adjuntos, no objetos físicos de Storage ni configuración Auth/Gmail real.'
echo 'El dump sintético se elimina al cerrar el job; solo se conserva el registro de evidencia, sin copia de producción.'
