import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');

test('la revocación de un rol limpia cotizaciones, clientes, adjuntos y personal cargados',()=>{
 const nodes=new Map();
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{textContent:'Datos privados anteriores',hidden:false});
  return nodes.get(id);
 };
 const context={
  $,staffAccessEpoch:0,registeredClientsLoadId:1,
  requests:[{folio:1}],projects:[{nombre:'Proyecto privado'}],
  clients:[{correo:'privado@example.test'}],emails:[{destinatario:'privado@example.test'}],
  staffRecords:[{nombre:'Operador'}],selectedRequest:'solicitud-privada',
  registeredClientsPage:3,registeredClientsSearch:'correo-privado'
 };
 const start=app.indexOf(' function clearStaffPrivateState(){');
 const end=app.indexOf(' async function recheckStaffOnResume(){',start);
 assert.ok(start>0&&end>start,'Debe existir limpieza de información privada');
 const clear=runInNewContext(app.slice(start,end)+';clearStaffPrivateState',context);
 clear();
 for(const field of ['requests','projects','clients','emails','staffRecords'])
  assert.equal(context[field].length,0,field);
 assert.equal(context.selectedRequest,null);
 assert.equal(context.registeredClientsPage,0);
 assert.equal(context.registeredClientsSearch,'');
 assert.equal(context.staffAccessEpoch,1);
 assert.equal(context.registeredClientsLoadId,2);
 for(const id of ['requests-body','stats','project-list','email-body','staff-list',
                   'registered-clients-body','request-detail']){
  assert.equal($(id).textContent,'',id);
 }
 assert.equal($('request-detail').hidden,true);
});

test('cambio de rol, desactivación y cierre de sesión invalidan la información privada',()=>{
 assert.match(app,/previousAuthorizedStaff&&\(!logged\|\|staffRole==='cliente'/);
 assert.match(app,/previousStaffRole!==staffRole\|\|previousStaffEmail!==staffEmail/);
 assert.match(app,/if\(previousAuthorizedStaff[\s\S]*?clearStaffPrivateState\(\)/);
 assert.match(app,/async function signOut\(\)[\s\S]*?clearStaffPrivateState\(\)/);
});

test('respuestas tardías no vuelven a mostrar cotizaciones ni personal',()=>{
 assert.match(app,/async function refreshDashboard\(\)[\s\S]*?const currentEpoch=staffAccessEpoch/);
 assert.match(app,/if\(currentEpoch!==staffAccessEpoch\|\|!logged\|\|staffRole==='cliente'\)return/);
 assert.match(app,/async function viewRequest\(id\)[\s\S]*?const currentEpoch=staffAccessEpoch/);
 assert.match(app,/async function fetchStaff\(\)[\s\S]*?const currentEpoch=staffAccessEpoch/);
 assert.match(app,/if\(currentEpoch!==staffAccessEpoch\|\|!logged\|\|staffRole!=='administrador'\)return/);
});

test('al volver al panel se consulta de nuevo el permiso, sin sondeo por cada tecla',()=>{
 assert.match(app,/window\.addEventListener\('focus',/);
 assert.match(app,/document\.addEventListener\('visibilitychange',/);
 assert.match(app,/if\(demo\|\|!sb\|\|currentView!=='admin'\|\|staffRecheckInFlight\)return/);
 assert.match(app,/Date\.now\(\)-lastStaffRecheck<15000/);
});

test('los cambios del frontend y Django están sincronizados',()=>{
 assert.equal(app,read('static/sefel/js/app.js'));
});


test('gestión de operadores revalida administrador activo en servidor para cada acción',()=>{
 const edge=read('supabase/functions/staff-management/handler.ts');
 assert.match(edge,/sup\.auth\.getUser\(token\)/);
 assert.match(edge,/from\('administrador'\)\.select\('rol,activo'\)\.eq\('id',user\.id\)/);
 assert.match(edge,/profile\?\.rol!=='administrador'\|\|!profile\?\.activo/);
 assert.match(edge,/if\(body\.action==='set_active'\)/);
 assert.match(edge,/if\(target\?\.rol!=='operador'\)/);
 assert.doesNotMatch(edge,/raw_user_meta_data/);
});

test('SQL de pruebas cubre acceso de cliente, consulta, operador activo e inactivo',()=>{
 const contract=read('tests/sql/staff-access.sql');
 assert.match(contract,/public\.is_operator\(\)/);
 assert.match(contract,/public\.is_staff\(\)/);
 assert.match(contract,/CREATE POLICY storage_intranet_lectura/);
 assert.match(contract,/Operador desactivado todavía puede leer datos/);
 assert.match(contract,/Consulta pudo cambiar el estado/);
 assert.match(contract,/Cliente ve solicitudes o documentos privados/);
 assert.match(contract,/Operador reactivado no recupera rol/);
});


test('adjuntos privados se descargan con sesión vigente, no con URL reutilizable',()=>{
 const start=app.indexOf(' async function viewRequest(id){');
 const end=app.indexOf(' async function saveRequestChanges(id){',start);
 assert.ok(start>0&&end>start);
 const view=app.slice(start,end);
 assert.doesNotMatch(view,/createSignedUrl\(/);
 assert.match(view,/storage\.from\('adjuntos'\)\.download\(file\.ruta_storage\)/);
 assert.match(view,/data-download-attachment/);
 assert.match(view,/currentEpoch!==staffAccessEpoch/);
 assert.match(view,/if\(!blob\|\|!logged\|\|staffRole==='cliente'\|\|currentEpoch!==staffAccessEpoch\)return/);
 assert.match(view,/URL\.revokeObjectURL\(objectUrl\)/);
 assert.doesNotMatch(view,/Abrir \(5 min\)/);
});

test('la función de personal impide operaciones de administrador desactivado',()=>{
 const edge=read('supabase/functions/staff-management/handler.ts');
 assert.match(edge,/sup\.auth\.getUser\(token\)/);
 assert.match(edge,/profile\?\.rol!=='administrador'\|\|!profile\?\.activo/);
});
