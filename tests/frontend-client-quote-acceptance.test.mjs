import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const html=read('frontend_estatico/index.html');
const djangoHtml=read('core/templates/core/index.html');
const css=read('frontend_estatico/styles.css');
const migration=read('supabase/migrations/20261216213605_sefel_client_quote_acceptance.sql');
const edge=read('supabase/functions/client-request-access/handler.ts');
const config=read('supabase/config.toml');

test('El portal de cliente muestra solicitudes, vinculación OTP y aceptación',()=>{
 for(const id of ['client-requests-list','client-request-link-form','client-request-code-form','client-request-code-panel','client-request-folio','client-request-code']) assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(app,/sefel_cliente_mis_solicitudes/);
 assert.match(app,/sefel_cliente_aceptar_cotizacion/);
 assert.match(app,/normalizedFolio=raw\.replace\(\/\^SEF-\?\//);
 assert.match(app,/Aceptar cotización/);
 assert.match(html,/correo de contacto/);
});

test('Las solicitudes históricas no se vinculan por coincidencia de correo',()=>{
 assert.match(html,/verificar un código enviado al correo de contacto/);
 assert.match(migration,/cliente_solicitud_access/);
 assert.match(migration,/correo_verificado_hash/);
 assert.match(edge,/Nunca se vincula por coincidencia de correo/);
 assert.match(edge,/sefel_cliente_solicitud_claim_start/);
});

test('El estado aceptada es visible y no puede asignarse manualmente por el personal',()=>{
 assert.match(app,/aceptada:'Aceptada por cliente'/);
 assert.match(html,/<option value="aceptada">Aceptadas<\/option>/);
 assert.match(app,/k==='aceptada'&&r\.estado!=='aceptada'\?'disabled':''/);
 assert.match(migration,/CHECK \(estado IN \('nueva', 'en_evaluacion', 'cotizada', 'aceptada', 'cerrada', 'vencida'\)\)/);
 assert.match(migration,/La aceptación debe provenir de la cuenta del cliente vinculada/);
 assert.match(migration,/REVOKE ALL ON FUNCTION public\\.sefel_validar_aceptacion_solicitud\\(\\)\\s+FROM PUBLIC, anon, authenticated, service_role/);
});

test('La aceptación queda fechada, atribuida al cliente y registrada en historial',()=>{
 assert.match(migration,/aceptada_en timestamptz/);
 assert.match(migration,/aceptada_por uuid;/);
 assert.match(migration,/actor_cliente_id uuid REFERENCES auth\.users/);
 assert.match(migration,/actor_cliente_nombre text/);
 assert.match(app,/actor_cliente_nombre/);
 assert.match(app,/Aceptada por cliente/);
});

test('El código OTP expira, limita intentos y queda asociado a usuario y solicitud',()=>{
 assert.match(migration,/expires_at timestamptz NOT NULL DEFAULT \(now\(\) \+ interval '10 minutes'\)/);
 assert.match(migration,/attempts BETWEEN 0 AND 5/);
 assert.match(migration,/email_hash text NOT NULL/);
 assert.match(migration,/ip_hash text NOT NULL/);
 assert.match(migration,/user_id uuid NOT NULL REFERENCES auth\.users/);
 assert.match(migration,/v_ip_count >= 3 OR v_email_count >= 3/);
 assert.match(config,/\[functions\.client-request-access\]\s+verify_jwt = true/);
});

test('El orden del tablero conserva prioridades e incorpora aceptadas',()=>{
 const start=app.indexOf('function requestQueueRank(req){');
 const end=app.indexOf('function requestDeadlineTimestamp(req){',start);
 assert.ok(start>=0&&end>start);
 const rank=new Function(app.slice(start,end)+';return requestQueueRank;')();
 assert.equal(rank({estado:'nueva',prioridad:'urgente'}),0);
 assert.equal(rank({estado:'vencida'}),1);
 assert.equal(rank({estado:'nueva',prioridad:'normal'}),2);
 assert.equal(rank({estado:'aceptada'}),4);
 assert.equal(rank({estado:'cotizada'}),5);
 assert.equal(rank({estado:'cerrada'}),6);
});

test('Las versiones estática y Django conservan los mismos cambios y estilos',()=>{
 assert.equal(app,read('static/sefel/js/app.js'));
 assert.equal(css,read('static/sefel/css/styles.css'));
 for(const id of ['client-requests-list','client-request-link-form','client-request-code-form'])
  assert.equal(djangoHtml.includes('id="'+id+'"'),true);
 assert.equal(html.includes('<option value="aceptada">Aceptadas</option>'),true);
 assert.equal(djangoHtml.includes('<option value="aceptada">Aceptadas</option>'),true);
});

test('El cliente usa únicamente RPC autenticadas para listar y aceptar sus solicitudes',()=>{
 assert.match(app,/sb\.rpc\('sefel_cliente_mis_solicitudes'\)/);
 assert.match(app,/sb\.rpc\('sefel_cliente_aceptar_cotizacion'/);
 assert.match(migration,/GRANT EXECUTE ON FUNCTION public\.sefel_cliente_mis_solicitudes\(\)\s+TO authenticated/);
 assert.match(migration,/GRANT EXECUTE ON FUNCTION public\.sefel_cliente_aceptar_cotizacion\(uuid\)\s+TO authenticated/);
});
