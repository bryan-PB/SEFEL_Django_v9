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


test('la revocación también elimina nombres de clientes, proyectos y formularios administrativos',()=>{
 const nodes=new Map();
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{
   textContent:'dato anterior',innerHTML:'<option>Cliente privado</option>',
   value:'correo-privado@example.test',hidden:false,
   reset(){this.resetCalled=true;}
  });
  return nodes.get(id);
 };
 const context={
  $,staffAccessEpoch:0,registeredClientsLoadId:0,
  requests:[{}],projects:[{}],clients:[{}],emails:[{}],staffRecords:[{}],
  selectedRequest:'uuid',registeredClientsPage:0,registeredClientsSearch:'privado'
 };
 const start=app.indexOf(' function clearStaffPrivateState(){');
 const end=app.indexOf(' async function recheckStaffOnResume(){',start);
 const clear=runInNewContext(app.slice(start,end)+';clearStaffPrivateState',context);
 clear();
 assert.equal($('project-client').innerHTML,'<option value="">Sin cliente asociado</option>');
 assert.equal($('assets-project').innerHTML,'<option value="">Selecciona un proyecto</option>');
 for(const id of ['project-form','service-add-form','staff-invite-form'])
  assert.equal($(id).resetCalled,true,id);
 for(const id of ['assets-list','service-admin-list','registered-clients-page-label'])
  assert.equal($(id).textContent,'',id);
 assert.equal($('assets-file').value,'');
 assert.equal($('registered-clients-search').value,'');
});

test('una consulta pendiente de archivos privados no restaura información tras revocar permisos',async()=>{
 const nodes=new Map();
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{value:id==='assets-project'?'project-secret':'',innerHTML:'',textContent:''});
  return nodes.get(id);
 };
 const pending={};
 const context={
  $,demo:false,logged:true,staffRole:'administrador',staffAccessEpoch:7,
  sb:{from(table){return {select(){return {eq(){return new Promise(resolve=>{pending[table]=resolve;});}};}}}},
  escapeHtml:value=>String(value)
 };
 const begin=app.indexOf(' async function renderAssets(){');
 const end=app.indexOf(' async function uploadAsset(){',begin);
 assert.ok(begin>0&&end>begin);
 const render=runInNewContext(app.slice(begin,end)+';renderAssets',context);
 const operation=render();
 assert.equal(typeof pending.foto_proyecto,'function');
 assert.equal(typeof pending.documento_proyecto,'function');
 // La sesión se revoca antes de recibir el resultado HTTP.
 context.staffAccessEpoch++;context.logged=false;
 $('assets-project').value='';
 $('assets-list').textContent='';
 pending.foto_proyecto({data:[{descripcion:'Plano privado'}],error:null});
 pending.documento_proyecto({data:[{nombre:'Contrato confidencial'}],error:null});
 await operation;
 assert.equal($('assets-list').innerHTML,'');
 assert.equal($('assets-list').textContent,'');
});

test('no muestra archivos de un proyecto anterior si cambió la selección durante la consulta',async()=>{
 const nodes=new Map();
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{value:id==='assets-project'?'project-1':'',innerHTML:'',textContent:''});
  return nodes.get(id);
 };
 const pending={};
 const ctx={
  $,demo:false,logged:true,staffRole:'administrador',staffAccessEpoch:9,
  sb:{from(table){return {select(){return {eq(){return new Promise(resolve=>{pending[table]=resolve;});}};}}}},
  escapeHtml:value=>String(value)
 };
 const a=app.indexOf(' async function renderAssets(){');
 const b=app.indexOf(' async function uploadAsset(){',a);
 const render=runInNewContext(app.slice(a,b)+';renderAssets',ctx);
 const task=render();
 $('assets-project').value='project-2';
 pending.foto_proyecto({data:[{descripcion:'Plano de proyecto 1'}],error:null});
 pending.documento_proyecto({data:[],error:null});
 await task;
 assert.equal($('assets-list').innerHTML,'');
});


function deferred(){
 let resolve;
 const promise=new Promise(res=>{resolve=res;});
 return {promise,resolve};
}
function authContext(sb){
 const nodes=new Map();
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{hidden:false,textContent:'',value:'',classList:{toggle(){}}});
  return nodes.get(id);
 };
 const ctx={
  sb,demo:false,logged:false,staffRole:'consulta',staffName:'',staffEmail:'',
  authViewCheckId:0,signupOpen:false,passwordFlow:null,
  registeredClientsLoadId:0,previousAuthenticatedCheck:0,
  $,
  updateHeaderAccount(){},
  setRoleControls(){},
  refreshDashboard:async()=>{},
  fetchStaff:()=>Promise.resolve(),
  clearStaffPrivateState(){ctx.cleared=(ctx.cleared||0)+1;},
 };
 const begin=app.indexOf(' async function displayAuth(){');
 const end=app.indexOf(' async function signIn(event){',begin);
 assert.ok(begin>0&&end>begin);
 const display=runInNewContext(app.slice(begin,end)+';displayAuth',ctx);
 return {ctx,$,display};
}

test('un resultado antiguo de getUser no inicia sesión tras cerrar o cambiar de usuario',async()=>{
 const getUser=deferred();
 let staffQueries=0;
 const {ctx,display}=authContext({
  auth:{getUser:()=>getUser.promise},
  from(){staffQueries++;throw Error('No debe consultar perfil antiguo');}
 });
 const pending=display();
 ctx.authViewCheckId++;
 getUser.resolve({data:{user:{id:'old-user',email:'old@example.test'}},error:null});
 await pending;
 assert.equal(staffQueries,0);
 assert.equal(ctx.logged,false);
 assert.equal(ctx.staffName,'');
});

test('la consulta de personal pendiente no restaura un administrador tras logout',async()=>{
 const profile=deferred();
 const {ctx,display}=authContext({
  auth:{getUser:async()=>({data:{user:{id:'admin-id',email:'admin@example.test'}},error:null})},
  from(){return {select(){return {eq(){return {maybeSingle:()=>profile.promise};}};}};}
 });
 const pending=display();
 await Promise.resolve();
 assert.equal(ctx.authViewCheckId,1);
 ctx.authViewCheckId++;
 profile.resolve({data:{nombre:'Administrador',rol:'administrador',activo:true},error:null});
 await pending;
 assert.equal(ctx.logged,false);
 assert.equal(ctx.staffRole,'consulta');
 assert.equal(ctx.staffEmail,'');
});

test('la creación pendiente del perfil cliente no sobreescribe otra sesión',async()=>{
 const profile=deferred();
 const {ctx,display}=authContext({
  auth:{getUser:async()=>({data:{user:{id:'client-id',email:'client@example.test'}},error:null})},
  from(){return {select(){return {eq(){return {maybeSingle:async()=>({data:null,error:null})};}};}};}
 });
 ctx.loadClientProfile=()=>profile.promise;
 const pending=display();
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 ctx.authViewCheckId++;
 profile.resolve({nombre:'Cliente autorizado'});
 await pending;
 assert.equal(ctx.logged,false);
 assert.equal(ctx.staffEmail,'');
 assert.equal(ctx.staffName,'');
});

test('la comprobación actual sí permite al administrador activo ingresar normalmente',async()=>{
 const {ctx,display}=authContext({
  auth:{getUser:async()=>({data:{user:{id:'admin-id',email:'admin@example.test'}},error:null})},
  from(){return {select(){return {eq(){return {maybeSingle:async()=>({
   data:{nombre:'Administradora de pruebas',rol:'administrador',activo:true},error:null
  })};}};}};}
 });
 await display();
 assert.equal(ctx.logged,true);
 assert.equal(ctx.staffRole,'administrador');
 assert.equal(ctx.staffName,'Administradora de pruebas');
 assert.equal(ctx.staffEmail,'admin@example.test');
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
