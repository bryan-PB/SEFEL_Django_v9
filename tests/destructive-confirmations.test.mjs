import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=(name)=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const policy=read('supabase/migrations/20261203_admin_delete_requests_confirmation.sql');

function makeConfirm({first=true,second=null}={}){
 const confirmCalls=[],promptCalls=[],messages=[];
 const window={
  confirm(text){confirmCalls.push(text);return first;},
  prompt(text){promptCalls.push(text);return second;}
 };
 const match=app.match(/ function confirmDestructiveAction\(kind,label,expected,warning,verb='Eliminar'\)\{[\s\S]*?\n \}/);
 assert.ok(match,'La función de doble confirmación debe existir');
 const fn=runInNewContext(match[0]+';confirmDestructiveAction',{window,message:(msg)=>messages.push(msg)});
 return {fn,confirmCalls,promptCalls,messages};
}

test('El mismo JS se publica en GitHub Pages y Django',()=>{
 assert.equal(app,django);
});

test('Cancelar la primera confirmación no abre la segunda',()=>{
 const x=makeConfirm({first:false,second:'SEF-000006'});
 assert.equal(x.fn('la solicitud','SEF-000006','SEF-000006','Se borrará.'),false);
 assert.equal(x.confirmCalls.length,1);
 assert.equal(x.promptCalls.length,0);
});

test('Cancelar la segunda confirmación protege la solicitud',()=>{
 const x=makeConfirm({first:true,second:null});
 assert.equal(x.fn('la solicitud','SEF-000006','SEF-000006','Se borrará.'),false);
 assert.equal(x.confirmCalls.length,1);
 assert.equal(x.promptCalls.length,1);
});

test('Un folio incorrecto no confirma una eliminación',()=>{
 const x=makeConfirm({first:true,second:'SEF-000005'});
 assert.equal(x.fn('la solicitud','SEF-000006','SEF-000006','Se borrará.'),false);
 assert.equal(x.messages.length,1);
});

test('Solo ambos pasos correctamente aceptados autorizan ejecutar la acción',()=>{
 const x=makeConfirm({first:true,second:'SEF-000006'});
 assert.equal(x.fn('la solicitud','SEF-000006','SEF-000006','Se borrará.'),true);
});

test('El botón para eliminar solicitudes solo se renderiza para administradores',()=>{
 assert.match(app,/const canDeleteRequest=canDates;/);
 assert.match(app,/const canWrite=\['administrador','operador'\]\.includes\(staffRole\),canDates=staffRole==='administrador'/);
 assert.match(app,/canDeleteRequest\?'<button id="detail-delete-request"/);
 assert.match(app,/if\(!logged\|\|staffRole!=='administrador'\|\|!r\)throw Error/);
 assert.match(app,/confirmDestructiveAction\('la solicitud',code,code/);
 assert.match(app,/\.from\('solicitud'\)\.delete\(\)\.eq\('id',id\)\.eq\('folio',r\.folio\)/);
 assert.match(app,/sb\.storage\.from\('adjuntos'\)\.remove\(paths\)/);
 assert.doesNotMatch(app,/deleteTestRequest\(/);
});

test('Proyecto, servicio, desactivación y datos demo requieren dos confirmaciones',()=>{
 assert.match(app,/confirmDestructiveAction\('el proyecto',p\.nombre,p\.nombre/);
 assert.match(app,/confirmDestructiveAction\('el servicio',x\.nombre,x\.nombre/);
 assert.match(app,/confirmDestructiveAction\('el acceso del operador',u\.nombre,u\.correo/);
 assert.match(app,/confirmDestructiveAction\('los datos de demostración','local','BORRAR DEMO'/);
});

test('Cerrar sesión pregunta antes de realizar signOut en ambos roles',()=>{
 assert.match(app,/\$\('logout'\)\.addEventListener\('click',\(\)=>\{if\(!window\.confirm\('¿Seguro que deseas cerrar sesión en SEFEL\?'\)\)return;signOut\(\)/);
});

test('Solo RLS administrador activo permite eliminar solicitudes y adjuntos',()=>{
 assert.match(policy,/CREATE POLICY solicitud_borrar_admin ON public\.solicitud/);
 assert.match(policy,/FOR DELETE TO authenticated/);
 assert.match(policy,/USING \(\(SELECT public\.is_admin\(\)\)\)/);
 assert.match(policy,/REVOKE DELETE ON public\.solicitud FROM anon, PUBLIC/);
 assert.match(policy,/bucket_id IN \('portafolio', 'proyectos', 'adjuntos'\)/);
 assert.match(policy,/DROP POLICY IF EXISTS solicitud_borrar_solo_prueba_qa/);
 assert.doesNotMatch(policy,/DELETE FROM public\.solicitud/);
});
