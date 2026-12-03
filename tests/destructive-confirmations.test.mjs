import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const css=read('frontend_estatico/styles.css');
const djangoCss=read('static/sefel/css/styles.css');
const policy=read('supabase/migrations/20261203_admin_delete_requests_confirmation.sql');

function fakeModal(){
 const node=()=>{
  const listeners=new Map();
  return {
   textContent:'',hidden:false,disabled:false,value:'',isConnected:true,open:false,
   addEventListener(type,handler){
    const all=listeners.get(type)||[];all.push(handler);listeners.set(type,all);
   },
   removeEventListener(type,handler){
    listeners.set(type,(listeners.get(type)||[]).filter(x=>x!==handler));
   },
   dispatch(type){
    const evt={preventDefault(){this.prevented=true;},prevented:false};
    for(const handler of [...(listeners.get(type)||[])])handler(evt);
    return evt;
   },
   focus(){document.activeElement=this;},
   showModal(){this.open=true;},
   close(){this.open=false;this.dispatch('close');},
  };
 };
 const names=['form','#sefel-dialog-title','#sefel-dialog-message','#sefel-dialog-step',
  '#sefel-dialog-verify','#sefel-dialog-expected','#sefel-dialog-input',
  '#sefel-dialog-error','#sefel-dialog-cancel','#sefel-dialog-confirm'];
 const nodes=Object.fromEntries(names.map(name=>[name,node()]));
 const dialog=node();
 dialog.dataset={};
 dialog.querySelector=name=>nodes[name];
 const document={activeElement:node(),getElementById:id=>id==='sefel-action-dialog'?dialog:null};
 const from=app.indexOf(' function ensureSefelDialog(){');
 const to=app.indexOf(' async function deleteRequest(id){',from);
 assert.ok(from>=0&&to>from,'Deben existir las funciones de diálogo SEFEL');
 const script=app.slice(from,to)+';({showSefelDialog,confirmDestructiveAction})';
 const api=runInNewContext(script,{document,Promise});
 return {nodes,dialog,...api};
}

test('GitHub Pages y Django usan los mismos archivos de UI',()=>{
 assert.equal(app,django);
 assert.equal(css,djangoCss);
});

test('Cerrar sesión se cancela desde un cuadro SEFEL, sin confirmaciones nativas',async()=>{
 const t=fakeModal();
 const task=t.showSefelDialog({title:'¿Cerrar sesión?',message:'Para ingresar de nuevo usa tu contraseña.',actionLabel:'Cerrar sesión',kind:'info'});
 assert.equal(t.dialog.open,true);
 assert.equal(t.nodes['#sefel-dialog-title'].textContent,'¿Cerrar sesión?');
 assert.equal(t.nodes['#sefel-dialog-cancel'].hidden,false);
 t.nodes['#sefel-dialog-cancel'].dispatch('click');
 assert.equal(await task,false);
 assert.equal(t.dialog.open,false);
 assert.doesNotMatch(app,/window\.(confirm|prompt)\s*\(/);
});

test('Confirmar cerrar sesión requiere la acción del usuario y devuelve true',async()=>{
 const t=fakeModal();
 const task=t.showSefelDialog({title:'¿Cerrar sesión?',message:'Confirma',actionLabel:'Cerrar sesión',kind:'info'});
 assert.equal(t.nodes['#sefel-dialog-confirm'].textContent,'Cerrar sesión');
 t.nodes.form.dispatch('submit');
 assert.equal(await task,true);
});

test('Borrar requiere advertencia y segunda confirmación con folio exacto',async()=>{
 const t=fakeModal();
 const task=t.confirmDestructiveAction('la solicitud','SEF-000006','SEF-000006','Se borrarán sus registros.');
 assert.equal(t.nodes['#sefel-dialog-step'].textContent,'PASO 1 DE 2 · CONFIRMACIÓN');
 assert.equal(t.nodes['#sefel-dialog-verify'].hidden,true);
 t.nodes.form.dispatch('submit');
 assert.equal(t.nodes['#sefel-dialog-verify'].hidden,false);
 assert.equal(t.nodes['#sefel-dialog-confirm'].disabled,true);
 t.nodes['#sefel-dialog-input'].value='SEF-000005';
 t.nodes['#sefel-dialog-input'].dispatch('input');
 assert.equal(t.nodes['#sefel-dialog-confirm'].disabled,true);
 t.nodes.form.dispatch('submit');
 assert.equal(t.dialog.open,true);
 t.nodes['#sefel-dialog-input'].value='SEF-000006';
 t.nodes['#sefel-dialog-input'].dispatch('input');
 assert.equal(t.nodes['#sefel-dialog-confirm'].disabled,false);
 t.nodes.form.dispatch('submit');
 assert.equal(await task,true);
 assert.equal(t.dialog.open,false);
});

test('Cancelar en segunda etapa y cerrar el diálogo impiden completar borrado',async()=>{
 const t=fakeModal();
 let task=t.confirmDestructiveAction('la solicitud','SEF-000006','SEF-000006','Advertencia.');
 t.nodes.form.dispatch('submit');
 t.nodes['#sefel-dialog-cancel'].dispatch('click');
 assert.equal(await task,false);
 task=t.confirmDestructiveAction('la solicitud','SEF-000006','SEF-000006','Advertencia.');
 t.dialog.close();
 assert.equal(await task,false);
});

test('Texto variable pasa por textContent y no por interpolación HTML',async()=>{
 const t=fakeModal();
 const malicious='<img src=x onerror=alert(1)>';
 const task=t.confirmDestructiveAction('el proyecto',malicious,malicious,'Prueba sin datos.');
 assert.match(t.nodes['#sefel-dialog-title'].textContent,/onerror=alert/);
 assert.match(app,/heading\.textContent=title/);
 assert.match(app,/messageNode\.textContent=body/);
 assert.match(app,/expectedText\.textContent=expected\|\|''/);
 t.nodes['#sefel-dialog-cancel'].dispatch('click');
 assert.equal(await task,false);
});

test('Los botones destructivos únicamente se muestran a administradores',()=>{
 assert.match(app,/const canDeleteRequest=canDates;/);
 assert.match(app,/canDates=staffRole==='administrador'/);
 assert.match(app,/canDeleteRequest\?'<button id="detail-delete-request"/);
 assert.match(app,/if\(!logged\|\|staffRole!=='administrador'\|\|!r\)throw Error/);
 assert.match(app,/if\(!await confirmDestructiveAction\('la solicitud',code,code/);
 assert.match(app,/\.from\('solicitud'\)\.delete\(\)\.eq\('id',id\)\.eq\('folio',r\.folio\)/);
 assert.match(app,/sb\.storage\.from\('adjuntos'\)\.remove\(paths\)/);
});

test('Proyectos, desactivaciones y limpieza demo usan cuadros propios con doble confirmación',()=>{
 assert.match(app,/await confirmDestructiveAction\('el proyecto',p\.nombre,p\.nombre/);
 assert.match(app,/await confirmDestructiveAction\('el servicio',x\.nombre,x\.nombre/);
 assert.match(app,/await confirmDestructiveAction\('el acceso del operador',u\.nombre,u\.correo/);
 assert.match(app,/await confirmDestructiveAction\('los datos de demostración','local','BORRAR DEMO'/);
});

test('El logout presenta diálogo previo y mensaje posterior en ambos roles',()=>{
 assert.match(app,/const approved=await showSefelDialog\(\{title:'¿Cerrar sesión\?'/);
 assert.match(app,/if\(!approved\)return;try\{await signOut\(\);await showSefelDialog\(\{title:'Sesión cerrada'/);
 assert.match(css,/\.sefel-dialog::backdrop/);
});

test('El aviso de éxito de Supabase desaparece, sin ocultar errores de conexión',()=>{
 assert.match(app,/\$\('environment-banner'\)\.textContent=connected\?'':'CONFIGURACIÓN INCOMPLETA/);
 assert.match(css,/\.environment:empty\{display:none\}/);
});

test('Permisos reales de eliminación permanecen en las políticas RLS',()=>{
 assert.match(policy,/CREATE POLICY solicitud_borrar_admin ON public\.solicitud/);
 assert.match(policy,/FOR DELETE TO authenticated/);
 assert.match(policy,/USING \(\(SELECT public\.is_admin\(\)\)\)/);
 assert.match(policy,/REVOKE DELETE ON public\.solicitud FROM anon, PUBLIC/);
 assert.doesNotMatch(policy,/DELETE FROM public\.solicitud/);
});
