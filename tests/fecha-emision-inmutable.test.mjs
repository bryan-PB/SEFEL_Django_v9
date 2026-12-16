import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const frontend=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const migration=read('supabase/migrations/20261203_solicitud_emision_inmutable.sql');

test('La emisión se deriva de la fecha original con zona horaria de Chile',()=>{
 const from=frontend.indexOf(' function fechaIngresoChile(iso){');
 const to=frontend.indexOf('\n }',from)+3;
 assert.ok(from>=0&&to>from,'La función local debe existir');
 const fecha=runInNewContext(frontend.slice(from,to)+';fechaIngresoChile',{Intl,Date});
 assert.equal(fecha('2026-12-03T02:16:19.527Z'),'2026-12-02');
 assert.equal(fecha('2026-12-03T17:07:14.808Z'),'2026-12-03');
 assert.equal(fecha('2026-07-01T02:00:00.000Z'),'2026-06-30');
});

test('La solicitud de demo guarda emisión al crearla',()=>{
 assert.match(frontend,/emitida_en:fechaIngresoChile\(createdAt\),analisis_vence_en:new Date\(Date\.parse\(createdAt\)\+30\*86400000\)\.toISOString\(\),cotizada_en:null,vencida_por:null/);
 assert.match(frontend,/vigencia_hasta:null,creado_en:createdAt/);
 assert.equal(frontend,django,'GitHub Pages y Django deben compartir lógica');
});

test('La intranet nunca presenta fecha de emisión editable',()=>{
 const beginning=frontend.indexOf('<div class="detail-section"><h4>Gestionar solicitud');
 const end=frontend.indexOf('\n  $(\'request-detail\')',beginning);
 const detail=frontend.slice(beginning,end);
 assert.match(detail,/Fecha de recepción \(automática\)/);
 assert.match(detail,/id="detail-issued"[^>]+disabled aria-describedby="detail-issued-help"/);
 assert.match(detail,/Se fija al recibir la solicitud y no puede modificarse/);
 assert.match(detail,/id="detail-expiry"[^>]+min="\$\{escapeHtml\(fechaHoyChile\(\)\)\}"[^>]+\$\{canEditExpiry\?'':'disabled'\}/);
 assert.match(detail,/no fijar fechas anteriores a hoy/);
});

test('Administrador y operador solo pueden editar vigencia y estados autorizados',()=>{
 const from=frontend.indexOf(' async function saveRequestChanges(id){');
 const to=frontend.indexOf(' // Primera confirmación',from);
 const code=frontend.slice(from,to);
 assert.match(code,/\['administrador','operador'\]\.includes\(staffRole\)/);
 assert.match(code,/sb\.rpc\('change_request_expiry',\{request_id:id,new_expiry:expiry\}\)/);
 assert.match(code,/sb\.rpc\('change_request_status',\{request_id:id,new_status:status\}\)/);
 assert.match(code,/if\(expiryChanged&&expiry&&expiry<fechaHoyChile\(\)\)/);
 assert.match(code,/if\(expiryChanged&&expiry&&expiry<issued\)/);
 assert.doesNotMatch(code,/(?:\.update\(\{|\bitem\.)emitida_en/);
 assert.match(code,/if\(expiryChanged\)item\.vigencia_hasta=expiry/);
});

test('La migración recupera solo fechas de ingreso originales sin tocar vigencias',()=>{
 assert.match(migration,/UPDATE public\.solicitud\s+SET emitida_en = \(creado_en AT TIME ZONE 'America\/Santiago'\)::date\s+WHERE emitida_en IS NULL/);
 assert.doesNotMatch(migration.split('CREATE OR REPLACE FUNCTION public.change_request_expiry')[0],/UPDATE public\.solicitud\s+SET\s+vigencia_hasta/i);
 assert.match(migration,/ALTER TABLE public\.solicitud ALTER COLUMN emitida_en SET NOT NULL/);
 assert.match(migration,/BEFORE INSERT OR UPDATE ON public\.solicitud/);
 assert.match(migration,/ELSIF NEW\.emitida_en IS DISTINCT FROM OLD\.emitida_en/);
 assert.match(migration,/NEW\.emitida_en := \(NEW\.creado_en AT TIME ZONE 'America\/Santiago'\)::date/);
});

test('RPC para vencimiento verifica rol, fecha y permisos explícitos',()=>{
 assert.match(migration,/CREATE OR REPLACE FUNCTION public\.change_request_expiry/);
 assert.match(migration,/public\.is_admin\(\) OR public\.is_operator\(\)/);
 assert.match(migration,/SECURITY DEFINER/);
 assert.match(migration,/SET search_path = ''/);
 assert.match(migration,/new_expiry < v_issued/);
 assert.match(migration,/UPDATE public\.solicitud SET vigencia_hasta = new_expiry/);
 assert.match(migration,/REVOKE ALL ON FUNCTION public\.change_request_expiry\(uuid,date\)\s+FROM PUBLIC, anon, authenticated/);
 assert.match(migration,/GRANT EXECUTE ON FUNCTION public\.change_request_expiry\(uuid,date\)\s+TO authenticated/);
 assert.doesNotMatch(migration,/\bDELETE FROM public\.(solicitud|historial_estado|cliente)\b/i);
});
