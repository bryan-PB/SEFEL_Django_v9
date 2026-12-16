import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const frontend=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');

function isolateFunction(begin,end,context){
 const a=frontend.indexOf(begin),b=frontend.indexOf(end,a+begin.length);
 assert.ok(a>=0&&b>a,'No se localizó la función requerida');
 const name=begin.match(/function\s+(\w+)/)?.[1];
 assert.ok(name);
 return runInNewContext(frontend.slice(a,b)+'\n;'+name,context);
}
function node(value=''){
 return {value,textContent:'',innerHTML:'',disabled:false,hidden:false,
  querySelectorAll(){return [];},
  focus(){this.focused=true;}};
}
function resendContext(){
 const nodes=new Map([
  ['login-email',node('cliente@ejemplo.test')],
  ['login-recovery-feedback',node()],
  ['login-resend-confirmation',node()]
 ]);
 const events=[];
 const context={
  demo:false,location:{origin:'https://sefel.example',pathname:'/'},
  lastConfirmationResendAt:0,
  sb:{auth:{resend:async payload=>{events.push(payload);return {error:null};}}},
  V:{t:value=>value.trim(),email:value=>value.includes('@')?null:'Correo inválido.'},
  $:id=>nodes.get(id),
  Date,
 };
 return {context,nodes,events,run:isolateFunction(
  ' async function resendSignupConfirmation(){',' async function signOut(){',context)};
}
test('se envía el reenvío de confirmación al correo registrado y nunca se da por confirmada la cuenta',async()=>{
 const {nodes,events,run}=resendContext();
 await run();
 assert.deepEqual(JSON.parse(JSON.stringify(events)),[{
  type:'signup',email:'cliente@ejemplo.test',
  options:{emailRedirectTo:'https://sefel.example/'}
 }]);
 assert.match(nodes.get('login-recovery-feedback').textContent,/Si existe una cuenta pendiente/);
 assert.equal(nodes.get('login-resend-confirmation').disabled,false);
});
test('el reenvío de confirmación impide solicitudes repetidas durante un minuto',async()=>{
 const {nodes,events,run}=resendContext();
 await run();await run();
 assert.equal(events.length,1);
 assert.match(nodes.get('login-recovery-feedback').textContent,/espera un minuto/);
});
test('se rechaza el correo no válido sin hacer ninguna llamada a Auth',async()=>{
 const {nodes,events,run}=resendContext();
 nodes.get('login-email').value='no-es-correo';
 await run();
 assert.equal(events.length,0);
 assert.equal(nodes.get('login-email').focused,true);
});
test('ante fallos del proveedor no se divulga si existe el correo',async()=>{
 const {context,nodes,run}=resendContext();
 context.sb.auth.resend=async()=>({error:{message:'User not found'}});
 await run();
 assert.doesNotMatch(nodes.get('login-recovery-feedback').textContent,/User not found/);
 assert.match(nodes.get('login-recovery-feedback').textContent,/No fue posible/);
 assert.equal(nodes.get('login-resend-confirmation').disabled,false);
});
test('la vista previa en modo demostración no envía correos',async()=>{
 const {context,events,run}=resendContext();
 context.demo=true;
 await run();
 assert.equal(events.length,0);
});
function directoryContext(responses){
 const nodes=new Map([
  ['registered-clients-body',node()],['registered-clients-feedback',node()],
  ['registered-clients-prev',node()],['registered-clients-next',node()],
  ['registered-clients-page-label',node()]
 ]);
 const calls=[];
 const context={
  logged:true,staffRole:'administrador',demo:false,
  registeredClientsLoadId:0,registeredClientsSearch:'',registeredClientsPage:0,
  $:id=>nodes.get(id),
  sb:{rpc:async(name,params)=>{calls.push({name,params});return responses[name]??{data:null,error:{code:'PGRST202',message:'missing'}};}},
  escapeHtml:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;'),
  fdate:value=>value||'',
  identityRutEditor:()=>'<span>RUT</span>',
  accountButtons:()=>'<button>Acciones</button>',
  accountState:()=> 'Activa',
  bindAccountButtons:()=>{},
  bindIdentityRutForms:()=>{},
 };
 return {context,nodes,calls,run:isolateFunction(
  ' async function fetchRegisteredClients(){',' async function fetchStaff(){',context)};
}
test('sin RPC v2, la intranet avisa que faltan las cuentas pendientes; no dice que no hay clientes',async()=>{
 const {nodes,calls,run}=directoryContext({
  list_registered_clients_v2:{data:null,error:{code:'PGRST202',message:'missing'}},
  list_registered_clients:{data:[],error:null}
 });
 await run();
 assert.deepEqual(calls.map(x=>x.name),['list_registered_clients_v4','list_registered_clients_v3','list_registered_clients_v2','list_registered_clients']);
 assert.match(nodes.get('registered-clients-feedback').textContent,/Directorio parcial/);
 assert.match(nodes.get('registered-clients-body').innerHTML,/no muestra las cuentas pendientes/);
 assert.doesNotMatch(nodes.get('registered-clients-body').innerHTML,/No hay cuentas de clientes registradas/);
});
test('con RPC v4, la intranet muestra cuentas pendientes sin incluir fichas de cotización',async()=>{
 const {nodes,calls,run}=directoryContext({
  list_registered_clients_v4:{data:[{
   nombre:'Camila Herrera',correo:'camila@example.test',
   registrado_en:'2026-12-07',confirmado:false
  }],error:null}
 });
 await run();
 assert.deepEqual(calls.map(x=>x.name),['list_registered_clients_v4']);
 assert.match(nodes.get('registered-clients-body').innerHTML,/Camila Herrera/);
 assert.match(nodes.get('registered-clients-body').innerHTML,/Pendiente de confirmación/);
 assert.doesNotMatch(nodes.get('registered-clients-feedback').textContent,/Directorio parcial/);
});
test('el formulario de cuenta y el de cotización siguen separados; sitios Django y estático alineados',()=>{
 assert.equal(frontend,django);
 for(const html of [read('frontend_estatico/index.html'),read('core/templates/core/index.html')]){
  assert.match(html,/id="login-resend-confirmation"/);
  assert.match(html,/id="client-register-form"/);
  assert.match(html,/id="request-form"/);
 }
 assert.match(frontend,/data:\{nombre_cliente:name,registro_cliente:true,rut_persona:rut,sefel_tipo_cuenta:'cliente'\}/);
 assert.match(frontend,/if\(user\.email_confirmed_at&&user\.user_metadata\?\.registro_cliente===true/);
 assert.match(frontend,/client-register-form'\)\.addEventListener\('submit',registerClient\)/);
});
