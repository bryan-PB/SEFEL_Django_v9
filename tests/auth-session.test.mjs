import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const frontend=readFileSync(new URL('../frontend_estatico/app.js',import.meta.url),'utf8');
const django=readFileSync(new URL('../static/sefel/js/app.js',import.meta.url),'utf8');

function authHarness(hash){
 const match=frontend.match(/ function initSupabase\(\)\{[\s\S]*?\n \}\n async function displayAuth\(\)/);
 assert.ok(match,'Debe existir initSupabase seguido de displayAuth');
 const source=match[0].replace(/\n async function displayAuth\(\)$/,'');
 const scheduled=[],calls=[];
 let listener;
 const context={
  cfg:{supabaseUrl:'https://example.supabase.co',publishableKey:'sb_publishable_test'},
  location:{hash,pathname:'/',search:''},URLSearchParams,sb:null,passwordFlow:null,authViewCheckId:0,signInInFlight:false,
  history:{state:null,replaceState:(_state,_unused,url)=>{calls.push('normalizar');context.location.hash=url.slice(url.indexOf('#'));}},
  setTimeout:fn=>scheduled.push(fn),
  displayAuth:()=>{calls.push('render');return Promise.resolve();},
  showView:name=>calls.push('view:'+name),
  message:e=>{throw Error(e);},
  formatError:e=>String(e),
  window:{supabase:{createClient:()=>({auth:{onAuthStateChange:fn=>{listener=fn;}}})}}
 };
 runInNewContext(source+'\nthis.init=initSupabase;',context);
 assert.equal(context.init(),true);
 return {calls,context,emit:(event,session)=>{
  listener(event,session);
  while(scheduled.length)scheduled.shift()();
 }};
}

test('Los dos frontends usan el mismo código de sesión',()=>assert.equal(frontend,django));
test('La sesión inicial y el inicio de sesión muestran el panel autorizado',()=>{
 const app=authHarness('#admin');
 app.emit('INITIAL_SESSION',{user:{id:'test'}});
 app.emit('SIGNED_IN',{user:{id:'test'}});
 assert.deepEqual(app.calls,['render','render']);
});
test('Un enlace de invitación abre la intranet después de validar la sesión',()=>{
 const app=authHarness('#access_token=test-token&type=invite');
 app.emit('SIGNED_IN',{user:{id:'test'}});
 assert.deepEqual(app.calls,['view:admin','render']);
});
test('Un enlace de recuperación permite mostrar el formulario del operador',()=>{
 const app=authHarness('#access_token=test-token&type=recovery');
 app.emit('PASSWORD_RECOVERY',{user:{id:'test'}});
 assert.equal(app.context.passwordFlow,'recovery');
 assert.deepEqual(app.calls,['view:admin','render']);
});
test('Cerrar sesión actualiza el formulario sin navegar desde la web pública',()=>{
 const app=authHarness('#inicio');
 app.emit('SIGNED_OUT',null);
 assert.deepEqual(app.calls,['render']);
});

test('Corrige el fragmento doble de recuperación antes de iniciar Supabase',()=>{
 const app=authHarness('#admin#access_token=test-token&refresh_token=test-refresh&type=recovery');
 assert.equal(app.context.location.hash,'#access_token=test-token&refresh_token=test-refresh&type=recovery');
 app.emit('PASSWORD_RECOVERY',{user:{id:'test'}});
 assert.equal(app.context.passwordFlow,'recovery');
 assert.deepEqual(app.calls,['normalizar','view:admin','render']);
});
test('Corrige el fragmento doble de invitación y carga el panel de operador',()=>{
 const app=authHarness('#admin#access_token=test-token&refresh_token=test-refresh&type=invite');
 assert.equal(app.context.location.hash,'#access_token=test-token&refresh_token=test-refresh&type=invite');
 app.emit('SIGNED_IN',{user:{id:'test'}});
 assert.deepEqual(app.calls,['normalizar','view:admin','render']);
});
test('No modifica las rutas ni los enlaces válidos',()=>{
 const login=authHarness('#admin');
 assert.equal(login.context.location.hash,'#admin');
 assert.deepEqual(login.calls,[]);
 const recovery=authHarness('#access_token=test-token&type=recovery');
 assert.equal(recovery.context.location.hash,'#access_token=test-token&type=recovery');
 assert.deepEqual(recovery.calls,[]);
});


test('Un enlace nuevo de invitación identifica solo la activación inicial',()=>{
 const app=authHarness('#access_token=invite-token&type=invite');
 assert.equal(app.context.passwordFlow,'invite');
 app.emit('SIGNED_IN',{user:{id:'test'}});
 assert.deepEqual(app.calls,['view:admin','render']);
});
test('El inicio normal nunca fuerza la creación de contraseña',()=>{
 const app=authHarness('#admin');
 assert.equal(app.context.passwordFlow,null);
 app.emit('SIGNED_IN',{user:{id:'operador'}});
 assert.equal(app.context.passwordFlow,null);
});
test('Cerrar sesión elimina el estado temporal de recuperación',()=>{
 const app=authHarness('#access_token=test&type=recovery');
 assert.equal(app.context.passwordFlow,'recovery');
 app.emit('SIGNED_OUT',null);
 assert.equal(app.context.passwordFlow,null);
});

test('El correo de recuperación vuelve a la raíz, sin fragmentos duplicados',()=>{
 assert.ok(frontend.includes("resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname})"));
 assert.ok(!frontend.includes("resetPasswordForEmail(email,{redirectTo:'https://sefel-django-v9.netlify.app/#admin'})"));
});


test('los cambios de identidad invalidan verificaciones Auth anteriores',()=>{
 const app=authHarness('#admin');
 assert.equal(app.context.authViewCheckId,0);
 app.emit('SIGNED_IN',{user:{id:'user1'}});
 assert.equal(app.context.authViewCheckId,1);
 app.emit('PASSWORD_RECOVERY',{user:{id:'user1'}});
 assert.equal(app.context.authViewCheckId,2);
 app.emit('SIGNED_OUT',null);
 assert.equal(app.context.authViewCheckId,3);
});

test('SIGNED_IN duplicado durante inicio manual no invalida la comprobación',()=>{
 const t=authHarness('#admin');t.context.signInInFlight=true;t.emit('SIGNED_IN',{user:{id:'admin'}});t.emit('INITIAL_SESSION',{user:{id:'admin'}});assert.equal(t.context.authViewCheckId,0);assert.deepEqual(t.calls,[]);
 t.emit('SIGNED_OUT',null);assert.equal(t.context.authViewCheckId,1);assert.deepEqual(t.calls,['render']);
});
