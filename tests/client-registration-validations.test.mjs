import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source=read('frontend_estatico/validaciones.js');
const staticValidator=read('static/sefel/js/validaciones.js');
const app=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const html=read('frontend_estatico/index.html');
const djangoHtml=read('core/templates/core/index.html');
const migration=read('supabase/migrations/20261203_registro_cliente_nombres_validos.sql');
const ctx={module:{exports:{}}};
runInNewContext(source,ctx);
const V=ctx.module.exports;

test('Mismos validadores y lógica de registro en Django y Pages',()=>{
 assert.equal(source,staticValidator);
 assert.equal(app,django);
 assert.match(html,/id="client-register-form" novalidate/);
 assert.match(djangoHtml,/id="client-register-form" novalidate/);
});

test('Nombres con repetición evidente o relleno no se aceptan',()=>{
 for(const nombre of ['jjjjjjjjjjjjjj','Jjjjj Jjjjj','Juan Jjjjjjj','asdfgh Pérez','qwerty Pérez','1234 12345','Juan123 Pérez']){
  assert.ok(V.clientName(nombre),JSON.stringify(nombre)+' debe rechazarse');
 }
});

test('Se conservan nombres reales con espacios, tildes y apóstrofes',()=>{
 for(const nombre of ['Bryan Peñailillo','María José O’Neill',"María José O'Neill",'José Pérez','Ana María','Lili Pérez','María-José Pérez']){
  assert.equal(V.clientName(nombre),null,JSON.stringify(nombre)+' debería aceptarse');
 }
});

test('El registro solicita un RUT personal, valida su dígito y lo envía a Supabase',()=>{
 assert.match(read('frontend_estatico/index.html'),/id="client-register-rut"/);
 assert.match(read('core/templates/core/index.html'),/id="client-register-rut"/);
 assert.match(app,/else if\(kind==='rut'\)error=rutOk\(value\)/);
 assert.match(app,/rut_persona:rut/);
 const start=app.indexOf(' function rutOk(');
 const end=app.indexOf(' function validateClient(',start);
 assert.ok(start>=0&&end>start);
 const {rutOk}=runInNewContext(app.slice(start,end)+';({rutOk})',{});
 assert.equal(rutOk('12.345.678-5'),true);
 assert.equal(rutOk('12.345.678-9'),false);
});

test('El correo mantiene validación de formato independiente de sugerencias del navegador',()=>{
 assert.equal(V.email('cliente@empresa.cl'),null);
 assert.equal(V.email('nombre.apellido+cotizacion@gmail.com'),null);
 for(const email of ['correo-mal','abc123','nombre@gmail.con','nombre@gmai1.com','nombre..apellido@empresa.cl']){
  assert.ok(V.email(email),email+' debe rechazarse');
 }
});

function simulate(fields){
 const nodes=new Map();
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{value:fields[id]||'',textContent:'',attributes:{},setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];}});
  return nodes.get(id);
 };
 const a=app.indexOf(' const clientRegisterFields={');
 const b=app.indexOf(' function showClientRegistration(open){',a);
 assert.ok(a>=0&&b>a,'Controlador de validaciones de registro');
 const t={V,$};
 const api=runInNewContext(app.slice(a,b)+';({validateClientRegisterField,clearClientRegisterErrors})',t);
 return {$,...api};
}
test('Al validar nombre repetitivo se marca en rojo y aparece mensaje debajo',()=>{
 const t=simulate({'client-register-name':'Jjjjjjjjjjjjj'});
 assert.ok(t.validateClientRegisterField('nombre'));
 assert.equal(t.$('client-register-name').attributes['aria-invalid'],'true');
 assert.match(t.$('client-register-name-error').textContent,/repetir|letra/i);
 t.$('client-register-name').value='Bryan Peñailillo';
 assert.equal(t.validateClientRegisterField('nombre'),null);
 assert.equal(t.$('client-register-name').attributes['aria-invalid'],'false');
 assert.equal(t.$('client-register-name-error').textContent,'');
});

test('Contraseña inferior a 12 caracteres o no coincidente se indica por campo',()=>{
 const t=simulate({'client-register-password':'123','client-register-confirm':'123456789012'});
 assert.ok(t.validateClientRegisterField('contrasena'));
 assert.ok(t.validateClientRegisterField('confirmacion'));
 assert.equal(t.$('client-register-password').attributes['aria-invalid'],'true');
 assert.equal(t.$('client-register-confirm').attributes['aria-invalid'],'true');
 t.$('client-register-password').value='ContraseñaNuevaSegura2026';
 t.$('client-register-confirm').value='ContraseñaNuevaSegura2026';
 assert.equal(t.validateClientRegisterField('contrasena'),null);
 assert.equal(t.validateClientRegisterField('confirmacion'),null);
});

test('Revisión durante escritura y envío solo después de validar todo',()=>{
 assert.match(app,/field\.addEventListener\('blur',\(\)=>validateClientRegisterField\(kind\)\)/);
 assert.match(app,/field\.addEventListener\('input',\(\)=>\{/);
 assert.match(app,/kind==='nombre'&&V\.t\(field\.value\)\.length>=5/);
 assert.match(app,/const firstError=Object\.keys\(issues\)\.find/);
 assert.match(app,/if\(firstError\)\{/);
 assert.match(app,/if\(!\$\('client-register-consent'\)\.checked\)/);
 assert.match(app,/sb\.auth\.signUp\(\{/);
 assert.match(app,/!V\.clientName\(name\)/);
});

test('El servidor refuerza nombre y apellido sin alterar solicitudes ni otras cuentas',()=>{
 assert.match(migration,/ALTER TABLE public\.cuenta_cliente/);
 assert.match(migration,/nombre ~ '\[\[:alpha:\]\]\+\[\[:space:\]\]\+\[\[:alpha:\]\]\+'/);
 assert.match(migration,/nombre !~\* '\(\[\[:alpha:\]\]\)\\1\{3,\}'/);
 assert.match(migration,/nombre !~\* '\(asdf\|qwer\|zxcv\|sdfgh\|hjkl\|lorem\)'/);
 assert.doesNotMatch(migration,/\b(?:UPDATE|DELETE FROM|TRUNCATE)\s+public\.(?:solicitud|cliente|administrador)/i);
});
