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
  location:{hash},URLSearchParams,sb:null,passwordRecovery:false,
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
 assert.equal(app.context.passwordRecovery,true);
 assert.deepEqual(app.calls,['view:admin','render']);
});
test('Cerrar sesión actualiza el formulario sin navegar desde la web pública',()=>{
 const app=authHarness('#inicio');
 app.emit('SIGNED_OUT',null);
 assert.deepEqual(app.calls,['render']);
});
