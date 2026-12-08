import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const html=read('frontend_estatico/index.html');

function roleHarness(role,flow,logged=true){
 const fields=new Map();
 const $=id=>{
  if(!fields.has(id))fields.set(id,{hidden:true,textContent:'',disabled:false});
  return fields.get(id);
 };
 const ctx={staffRole:role,passwordFlow:flow,logged,demo:false,currentTab:'solicitudes',all:()=>[],$,showAdminTab(){}};
 const start=app.indexOf(' function setRoleControls(){');
 const end=app.indexOf(' function message(',start);
 assert.ok(start>=0&&end>start,'Se encontró setRoleControls');
 runInNewContext(app.slice(start,end)+';setRoleControls();',ctx);
 return {fields,$,ctx};
}
function passwordHarness({pw='LargaContraseña!2026',confirm='LargaContraseña!2026',error=null}={}){
 const els=new Map();
 const $=id=>{
  if(!els.has(id))els.set(id,{value:'',textContent:'',disabled:false,hidden:false,focus(){},scrollIntoView(){},
   reset(){this.resetWasCalled=true;for(const field of ['operator-new-password','operator-confirm-password'])$(field).value='';}});
  return els.get(id);
 };
 $('operator-new-password').value=pw;
 $('operator-confirm-password').value=confirm;
 const calls=[];
 const ctx={demo:false,logged:true,passwordFlow:'change',sb:{auth:{updateUser:async ({password})=>{calls.push(password);return {error};}}},
  $,setRoleControls(){ctx.panelRendered=true;$('operator-password-panel').hidden=!ctx.passwordFlow;},
  message:(message,type)=>calls.push([message,type]),formatError:e=>String(e)};
 const start=app.indexOf(' async function updateOperatorPassword(event){');
 const end=app.indexOf(' function refreshTurnstileState(){',start);
 assert.ok(start>=0&&end>start,'Se encontró updateOperatorPassword');
 const api=runInNewContext(app.slice(start,end)+';({updateOperatorPassword})',ctx);
 return {ctx,$,calls,submit:()=>api.updateOperatorPassword({preventDefault(){}})};
}

test('La interfaz y su comportamiento son idénticos en GitHub Pages y Django',()=>{
 assert.equal(app,django);
});

test('Operador autenticado con contraseña existente: formulario oculto',()=>{
 const { $ }=roleHarness('operador',null);
 assert.equal($('operator-password-panel').hidden,true);
});

test('Administrador autenticado sin enlace: formulario oculto',()=>{
 const { $ }=roleHarness('administrador',null);
 assert.equal($('operator-password-panel').hidden,true);
});

test('Invitación nueva: formulario visible y texto específico de activación',()=>{
 const {$}=roleHarness('operador','invite');
 assert.equal($('operator-password-panel').hidden,false);
 assert.equal($('account-password-title').textContent,'Activa tu cuenta');
 assert.equal($('account-password-cancel').hidden,true);
});

test('Recuperación: formulario visible incluso para el administrador',()=>{
 const {$}=roleHarness('administrador','recovery');
 assert.equal($('operator-password-panel').hidden,false);
 assert.equal($('account-password-title').textContent,'Restablecer contraseña');
});

test('Cambio voluntario: cuadro visible, cancelable y con su propio título',()=>{
 const {$}=roleHarness('operador','change');
 assert.equal($('operator-password-panel').hidden,false);
 assert.equal($('account-password-title').textContent,'Cambiar contraseña');
 assert.equal($('account-password-cancel').hidden,false);
});

test('No se puede enviar si las contraseñas son diferentes',async()=>{
 const t=passwordHarness({confirm:'OtraContraseña!2026'});
 await t.submit();
 assert.deepEqual(t.calls,[]);
 assert.match(t.$('operator-password-feedback').textContent,/no coinciden/);
});

test('Mínimo 12 caracteres antes de llamar a Supabase',async()=>{
 const t=passwordHarness({pw:'corta',confirm:'corta'});
 await t.submit();
 assert.deepEqual(t.calls,[]);
 assert.match(t.$('operator-password-feedback').textContent,/12 caracteres/);
});

test('Contraseña actualizada: cierra el panel sin guardar indicadores locales',async()=>{
 const t=passwordHarness();
 await t.submit();
 assert.equal(t.calls[0],'LargaContraseña!2026');
 assert.equal(t.ctx.passwordFlow,null);
 assert.equal(t.$('operator-password-panel').hidden,true);
 assert.equal(t.$('operator-new-password').value,'');
 assert.equal(t.$('operator-confirm-password').value,'');
 assert.match(t.calls[1][0],/actualizó correctamente/);
 assert.doesNotMatch(app,/localStorage\.setItem\(\s*['"](?:password|passwordFlow|passwordCreated)/);
});

test('Error del servidor no oculta el cuadro ni declara éxito',async()=>{
 const t=passwordHarness({error:{message:'Demasiadas solicitudes'}});
 await t.submit();
 assert.equal(t.ctx.passwordFlow,'change');
 assert.match(t.$('operator-password-feedback').textContent,/Demasiadas solicitudes/);
});

test('Los controles para recuperar o cambiar la clave están disponibles',()=>{
 assert.match(html,/id="login-recovery"[^>]*>¿Olvidaste tu contraseña\?/);
 assert.match(html,/id="account-change-password"[^>]*>Cambiar contraseña/);
 assert.match(html,/id="operator-confirm-password"[^>]*type="password"/);
 assert.match(app,/resetPasswordForEmail\(email,\{redirectTo:location\.origin\+location\.pathname\}\)/);
 assert.doesNotMatch(app,/staffRole!=='operador'&&!passwordRecovery/);
 assert.match(app,/Una sesión normal no debe abrir el formulario de invitación\.[\s\S]*?passwordFlow=null;/);
});

test('Cliente autenticado puede abrir y cancelar el formulario de cambio',()=>{
 const {$}=roleHarness('cliente','change');
 assert.equal($('operator-password-panel').hidden,false);
 assert.equal($('account-password-cancel').hidden,false);
 assert.equal($('account-password-title').textContent,'Cambiar contraseña');
 assert.equal(roleHarness('cliente',null).$('operator-password-panel').hidden,true);
});
test('Cliente puede recuperar la contraseña desde un enlace',()=>{
 const {$}=roleHarness('cliente','recovery');
 assert.equal($('operator-password-panel').hidden,false);
 assert.equal($('account-password-title').textContent,'Restablecer contraseña');
 assert.equal(roleHarness('cliente','recovery',false).$('operator-password-panel').hidden,true);
});
function panelAncestors(source,id){
 const stack=[];
 for(const match of source.matchAll(/<\/?(?:div|section|form)\b[^>]*>/gi)){
  const tag=match[0],closing=tag.startsWith('</'),name=tag.match(/^<\/?(\w+)/)[1].toLowerCase();
  if(closing){const i=stack.map(x=>x.name).lastIndexOf(name);if(i>=0)stack.splice(i);continue;}
  const found=tag.match(/\bid="([^"]+)"/)?.[1];
  if(found===id)return stack.map(x=>x.id).filter(Boolean);
  stack.push({name,id:found});
 }
 throw Error('Panel ausente: '+id);
}
test('El formulario de contraseña no está dentro de un panel restringido en ninguna plantilla',()=>{
 for(const source of [html,read('core/templates/core/index.html')]){
  const parents=panelAncestors(source,'operator-password-panel');
  assert.ok(parents.includes('view-admin'),'El formulario pertenece a la vista de cuenta');
  for(const id of ['admin-block','client-block','login-block','client-register-block'])assert.ok(!parents.includes(id),'Contenedor oculto: '+id);
  for(const id of ['operator-password-panel','operator-password-form','account-password-title','account-password-description','operator-new-password','operator-confirm-password','account-password-submit','account-password-cancel','operator-password-feedback']){
   assert.equal([...source.matchAll(new RegExp('id="'+id+'"','g'))].length,1,'Control único: '+id);
  }
 }
});
