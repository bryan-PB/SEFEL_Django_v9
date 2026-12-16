import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const frontend=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const publicHtml=read('frontend_estatico/index.html');
const djangoHtml=read('core/templates/core/index.html');
const publicCss=read('frontend_estatico/styles.css');
const djangoCss=read('static/sefel/css/styles.css');
const migration=read('supabase/migrations/20261216210014_sefel_request_deadlines.sql');

function extractFunction(source,signature){
 const start=source.indexOf(signature);
 assert.ok(start>=0,'No existe '+signature);
 const open=source.indexOf('{',start);
 let depth=0;
 for(let i=open;i<source.length;i++){
  if(source[i]==='{')depth++;
  else if(source[i]==='}'){
   depth--;
   if(depth===0)return source.slice(start,i+1);
  }
 }
 throw new Error('Función sin cierre: '+signature);
}

test('Las versiones de GitHub Pages y Django usan la misma lógica de plazos',()=>{
 assert.equal(frontend,django);
 assert.equal(publicCss,djangoCss);
});

test('Cada solicitud nueva recibe un plazo interno de 30 días desde su creación',()=>{
 assert.match(frontend,/analisis_vence_en:new Date\(Date\.parse\(createdAt\)\+30\*86400000\)\.toISOString\(\)/);
 assert.match(migration,/SET analisis_vence_en = creado_en \+ interval '30 days'/);
 assert.match(migration,/NEW\.analisis_vence_en := NEW\.creado_en \+ interval '30 days'/);
});

test('Al marcar Cotizada se registra el envío y se asignan 30 días de vigencia',()=>{
 assert.match(migration,/NEW\.cotizada_en := now\(\)/);
 assert.match(migration,/NEW\.vigencia_hasta := v_hoy_chile \+ 30/);
 assert.match(migration,/La vigencia solo se puede ajustar después de enviar la cotización/);
 assert.match(migration,/UPDATE public\.solicitud\s+SET vigencia_hasta = NULL\s+WHERE estado IN \('nueva', 'en_evaluacion'\)/);
 assert.match(migration,/OLD\.estado IN \('cotizada', 'vencida', 'cerrada'\)\s+AND NEW\.estado IN \('nueva', 'en_evaluacion'\)/);
 assert.match(migration,/NEW\.estado = 'cotizada'\s+AND OLD\.estado IN \('nueva', 'en_evaluacion'\)\s+AND now\(\) >= OLD\.analisis_vence_en/);
 assert.match(frontend,/Se establece automáticamente por 30 días al marcar la solicitud como Cotizada/);
});

test('El cron de PostgreSQL vence análisis y cotizaciones sin depender del navegador',()=>{
 assert.match(migration,/estado IN \('nueva', 'en_evaluacion'\)\s+AND now\(\) >= analisis_vence_en/);
 assert.match(migration,/estado = 'cotizada'\s+AND vigencia_hasta IS NOT NULL\s+AND v_hoy_chile > vigencia_hasta/);
 assert.match(migration,/cron\.schedule\(\s+'sefel-request-expiry-every-15-min',\s+'\*\/15 \* \* \* \*'/);
 assert.match(migration,/SELECT public\.sefel_actualizar_vencimientos\(\)/);
 assert.match(frontend,/setInterval\(\(\)=>\{\s*if\(demo\|\|document\.visibilityState!=='visible'\|\|!logged\|\|staffRole==='cliente'\|\|currentView!=='admin'\|\|currentTab!=='solicitudes'\|\|!\$\('request-detail'\)\.hidden\)return;\s*refreshDashboard\(\)\.catch\(e=>console\.warn\('Actualización automática de solicitudes',e\)\);\s*\},5\*60\*1000\)/);
});

test('Vencida distingue si caducó el análisis interno o la cotización',()=>{
 assert.match(migration,/vencida_por IN \('analisis', 'cotizacion'\)/);
 assert.match(migration,/estado <> 'cotizada' OR \(vigencia_hasta IS NOT NULL AND cotizada_en IS NOT NULL\)/);
 assert.match(migration,/estado <> 'vencida' OR vencida_por IS NOT NULL/);
 assert.match(migration,/NEW\.vencida_por := 'analisis'/);
 assert.match(migration,/NEW\.vencida_por := 'cotizacion'/);
 assert.match(migration,/OLD\.estado IN \('nueva', 'en_evaluacion'\)\s+AND now\(\) >= OLD\.analisis_vence_en/);
 assert.match(frontend,/Venció \$\{label\.toLowerCase\(\)\}/);
 assert.match(frontend,/r\.vencida_por==='cotizacion'/);
 assert.match(frontend,/analysisAlreadyExpired=status==='cotizada'/);
 assert.match(frontend,/El plazo interno de 30 días ya había vencido/);
});

test('La base de datos rechaza fechas de vencimiento anteriores a hoy',()=>{
 assert.match(migration,/new_expiry < v_hoy_chile/);
 assert.match(migration,/NEW\.vigencia_hasta < v_hoy_chile/);
 assert.match(frontend,/expiry<fechaHoyChile\(\)/);
 assert.match(frontend,/min="\$\{escapeHtml\(fechaHoyChile\(\)\)\}"/);
});

test('El tablero ofrece el filtro Vencidas y muestra alertas por tramos de días',()=>{
 for(const html of [publicHtml,djangoHtml]){
  assert.match(html,/<option value="vencida">Vencidas<\/option>/);
 }
 assert.match(frontend,/if\(info\.days<=3\)/);
 assert.match(frontend,/if\(info\.days<=7\)/);
 assert.match(frontend,/Vencidas',requests\.filter\(r=>r\.estado==='vencida'\)\.length/);
});

test('La cola prioriza urgentes y después vencidas, normales y flexibles',()=>{
 const rank=runInNewContext(extractFunction(frontend,'function requestQueueRank(req)')+';requestQueueRank');
 assert.equal(rank({estado:'nueva',prioridad:'urgente'}),0);
 assert.equal(rank({estado:'cotizada',prioridad:'urgente'}),0);
 assert.equal(rank({estado:'vencida'}),1);
 assert.equal(rank({estado:'en_evaluacion',prioridad:'normal'}),2);
 assert.equal(rank({estado:'nueva',prioridad:'flexible'}),3);
 assert.equal(rank({estado:'aceptada'}),4);
 assert.equal(rank({estado:'cotizada'}),5);
 assert.equal(rank({estado:'cerrada'}),6);
 assert.match(frontend,/requestQueueRank\(a\)-requestQueueRank\(b\)\|\|requestDeadlineTimestamp\(a\)-requestDeadlineTimestamp\(b\)/);
});

test('El cálculo de 30 días respeta cambios de mes y año',()=>{
 const addDays=runInNewContext(extractFunction(frontend,'function sumarDiasFecha(fecha,dias)')+';sumarDiasFecha');
 assert.equal(addDays('2026-12-16',30),'2027-01-15');
 assert.equal(addDays('2027-01-01',30),'2027-01-31');
 assert.equal(addDays('2027-02-01',30),'2027-03-03');
});

test('El estado Vencida es automático y no se puede seleccionar manualmente',()=>{
 assert.match(frontend,/vencida:'Vencida'/);
 assert.match(frontend,/k==='vencida'&&r\.estado!=='vencida'\?'disabled':''/);
 assert.match(migration,/La solicitud todavía no cumple las condiciones para vencer/);
});

