import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const html=read('frontend_estatico/index.html');
const djangoHtml=read('core/templates/core/index.html');
const migration=read('supabase/migrations/20261203_cuentas_clientes_registro.sql');

test('GitHub Pages y Django comparten la autenticación de cuatro niveles',()=>{
 assert.equal(app,django);
 assert.match(html,/id="client-register-form"/);
 assert.match(html,/id="client-block"/);
 assert.match(html,/id="login-register-toggle"[^>]*>Registrarme como cliente/);
 assert.match(djangoHtml,/id="client-register-form"/);
});

test('La tabla de clientes es distinta de las fichas de cotización',()=>{
 assert.match(migration,/CREATE TABLE IF NOT EXISTS public\.cuenta_cliente/);
 assert.match(migration,/user_id uuid PRIMARY KEY REFERENCES auth\.users\(id\)/);
 assert.doesNotMatch(migration,/ALTER TABLE public\.cliente /);
 assert.doesNotMatch(migration,/UPDATE public\.solicitud|DELETE FROM public\.solicitud/);
});

test('RLS permite solo ver y registrar perfil propio, no escribir ni borrar',()=>{
 assert.match(migration,/ALTER TABLE public\.cuenta_cliente ENABLE ROW LEVEL SECURITY/);
 assert.match(migration,/REVOKE ALL ON TABLE public\.cuenta_cliente FROM PUBLIC, anon, authenticated/);
 assert.match(migration,/GRANT SELECT, INSERT ON TABLE public\.cuenta_cliente TO authenticated/);
 assert.match(migration,/FOR SELECT TO authenticated\s+USING \(user_id = \(SELECT auth\.uid\(\)\) AND NOT \(SELECT public\.is_staff\(\)\)\)/);
 assert.match(migration,/FOR INSERT TO authenticated\s+WITH CHECK \(user_id = \(SELECT auth\.uid\(\)\) AND NOT \(SELECT public\.is_staff\(\)\)\)/);
 assert.doesNotMatch(migration,/GRANT (?:UPDATE|DELETE|ALL) ON TABLE public\.cuenta_cliente/);
});

function harness({staff=null,client=null,authUser=true}={}){
 const events=[];
 const nodes=new Map();
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{hidden:false,textContent:''});
  return nodes.get(id);
 };
 const context={logged:false,signupOpen:false,registeredClientsLoadId:0,authViewCheckId:0,signInInFlight:false,staffRole:'consulta',staffName:'',staffEmail:'',
  sb:{auth:{getUser:async()=>({data:{user:authUser?{id:'user-id',email:'cliente@example.cl',email_confirmed_at:'2026-12-03T12:00:00Z',user_metadata:{}}:null},error:null})},
   from(table){
    return {select(cols){
      events.push(table);
      return {eq(){
       return {maybeSingle:async()=>({data:table==='administrador'?staff:client,error:null})};
      }};
    }};
   }},
  demo:false, $,
  updateHeaderAccount(){events.push('header')},
  setRoleControls(){events.push('controls')},
  refreshDashboard:async()=>{events.push('dashboard')},
  refreshClientRequests:async()=>{events.push('client-requests')},
  fetchStaff:async()=>{events.push('stafflist')},
  loadClientProfile:async()=>{events.push('own-client-profile');return client}
 };
 const a=app.indexOf(' async function displayAuth(){');
 const b=app.indexOf(' async function signIn(event){',a);
 assert.ok(a>=0&&b>a);
 const api=runInNewContext(app.slice(a,b)+';({displayAuth})',context);
 return {display:()=>api.displayAuth(),events,nodes,context,$};
}

test('El cliente ve su cuenta y nunca solicita datos de administración',async()=>{
 const t=harness({client:{nombre:'Cliente Ejemplo'}});
 await t.display();
 assert.equal(t.$('client-block').hidden,false);
 assert.equal(t.$('admin-block').hidden,true);
 assert.equal(t.$('login-block').hidden,true);
 assert.ok(t.events.includes('own-client-profile'));
 assert.ok(!t.events.includes('dashboard'));
 assert.equal(t.context.staffRole,'cliente');
 assert.equal(t.context.staffName,'Cliente Ejemplo');
});

test('Operador mantiene exclusivamente el panel de personal',async()=>{
 const t=harness({staff:{rol:'operador',activo:true,nombre:'Operador Ejemplo'}});
 await t.display();
 assert.equal(t.$('client-block').hidden,true);
 assert.equal(t.$('admin-block').hidden,false);
 assert.ok(t.events.includes('dashboard'));
 assert.ok(!t.events.includes('own-client-profile'));
});

test('Administrador puede cargar su panel, sin convertir cuentas',async()=>{
 const t=harness({staff:{rol:'administrador',activo:true,nombre:'Administrador Ejemplo'}});
 await t.display();
 assert.ok(t.events.includes('stafflist'));
 assert.ok(t.events.includes('dashboard'));
 assert.ok(!t.events.includes('own-client-profile'));
});

test('Operador desactivado no puede reciclar su perfil como cliente',async()=>{
 const t=harness({staff:{rol:'operador',activo:false,nombre:'Desactivado'}});
 await t.display();
 assert.equal(t.$('client-block').hidden,true);
 assert.equal(t.$('admin-block').hidden,true);
 assert.ok(!t.events.includes('own-client-profile'));
});

test('Visitantes sin sesión permanecen sin acceso privado',async()=>{
 const t=harness({authUser:false});
 await t.display();
 assert.equal(t.$('login-block').hidden,false);
 assert.equal(t.$('client-block').hidden,true);
 assert.equal(t.$('admin-block').hidden,true);
});

test('Solo tras verificar email y si hubo registro se permite crear perfil cliente',()=>{
 const a=app.indexOf(' async function loadClientProfile(user){');
 const b=app.indexOf(' function showClientRegistration(open){',a);
 const method=app.slice(a,b);
 assert.match(method,/user\.email_confirmed_at&&user\.user_metadata\?\.registro_cliente===true/);
 assert.match(method,/if\(lookup\.data\)return lookup\.data/);
 assert.match(method,/\.insert\(\{user_id:user\.id,nombre:name\}\)/);
 assert.doesNotMatch(method,/['"]administrador['"]|['"]operador['"]/);
});

test('Registro requiere dos contraseñas iguales, nombre válido y consentimiento',()=>{
 assert.match(html,/id="client-register-name"/);
 assert.match(html,/id="client-register-confirm"[^>]*type="password"/);
 assert.match(html,/id="client-register-consent"[^>]*type="checkbox" required/);
 assert.match(app,/kind==='contrasena'\)error=value.length<12/);
 assert.match(app,/kind==='confirmacion'\)error=!value/);
 assert.ok(app.includes("if(!$('client-register-consent').checked)"));
 assert.match(app,/const issues=Object.fromEntries\(Object.keys\(clientRegisterFields\)/);
 assert.match(app,/sb\.auth\.signUp\(\{/);
 assert.match(app,/emailRedirectTo:location\.origin\+location\.pathname/);
});

test('Clientes conservan recuperación, cambio voluntario de contraseña y salida',()=>{
 assert.match(app,/resetPasswordForEmail\(email,\{redirectTo:location\.origin\+location\.pathname\}\)/);
 assert.match(app,/\$\('client-change-password'\)\.addEventListener\('click',openPasswordChange\)/);
 assert.match(app,/for\(const id of \['logout','client-logout'\]\)/);
 assert.match(app,/logged=false;passwordFlow=null;signupOpen=false;/);
});
