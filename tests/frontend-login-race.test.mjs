import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';
const app=readFileSync(new URL('../frontend_estatico/app.js',import.meta.url),'utf8');
const a=app.indexOf(' async function displayAuth(){'),b=app.indexOf(' async function requestPasswordRecovery(){',a);
function setup({staff={activo:true,rol:'administrador',nombre:'Administrador'},error=null,stale=false,delay=false}={}){
 const nodes=new Map(),button={disabled:false},calls={login:0,logout:0,dashboard:0};let release;
 const gate=new Promise(r=>release=r);
 const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'test',hidden:false,textContent:'',querySelector:()=>button});return nodes.get(id);};
 const context={demo:false,signInInFlight:false,authViewCheckId:0,logged:false,staffRole:'consulta',staffName:'',staffEmail:'',signupOpen:false,registeredClientsLoadId:0,passwordFlow:null,$,updateHeaderAccount(){},setRoleControls(){},clearStaffPrivateState(){},refreshDashboard:async()=>{calls.dashboard++},fetchStaff:async()=>{},loadClientProfile:async()=>null,sb:{auth:{signInWithPassword:async()=>{calls.login++;if(delay)await gate;return {error:null}},getUser:async()=>{if(stale)context.authViewCheckId++;return {data:{user:{id:'admin-id',email:'admin@example.test'}},error}},signOut:async()=>{calls.logout++}},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:staff,error:null})})})})}};
 const api=runInNewContext(app.slice(a,b)+';({signIn,displayAuth})',context);
 return {context,calls,$,button,release,login:()=>api.signIn({preventDefault(){}})};
}
test('administrador activo inicia sesión sin cierre espurio',async()=>{const x=setup();await x.login();assert.equal(x.context.logged,true);assert.equal(x.context.staffRole,'administrador');assert.equal(x.calls.logout,0);assert.equal(x.calls.dashboard,1);assert.equal(x.$('login-error').textContent,'');});
test('una comprobación invalidada no cierra una sesión válida',async()=>{const x=setup({stale:true});await x.login();assert.equal(x.calls.logout,0);assert.match(x.$('login-error').textContent,/sesión cambió/);assert.equal(x.button.disabled,false);});
test('fallo de verificación no se confunde con cuenta inactiva',async()=>{const x=setup({error:new Error('red')});await x.login();assert.equal(x.calls.logout,0);assert.match(x.$('login-error').textContent,/No se pudo verificar/);});
test('personal inactivo sigue denegado',async()=>{const x=setup({staff:{activo:false,rol:'operador'}});await x.login();assert.equal(x.context.logged,false);assert.equal(x.calls.logout,1);assert.equal(x.calls.dashboard,0);});
test('dos pulsaciones no inician dos sesiones',async()=>{const x=setup({delay:true});const first=x.login();assert.equal(x.button.disabled,true);await x.login();assert.equal(x.calls.login,1);x.release();await first;assert.equal(x.button.disabled,false);});
