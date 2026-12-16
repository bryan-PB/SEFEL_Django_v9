import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js'),start=app.indexOf(' function accountState('),end=app.indexOf(' async function fetchStaff(){',start);
const record={id:'test-id',nombre:'Cliente',correo:'cliente@example.test',activo:true};
function fixture(answer,overrides={}){
 const calls=[],elements=new Map(),button={disabled:false};
 const ctx={demo:false,logged:true,staffRole:'administrador',staffAccessEpoch:1,escapeHtml:String,
 $:id=>{if(!elements.has(id))elements.set(id,{textContent:''});return elements.get(id);},
 showSefelDialog:async opts=>{calls.push(['dialog',opts]);return answer;},
 confirmDestructiveAction:async()=>answer,invokeFunction:async(name,body)=>{calls.push(['invoke',body]);return {mensaje:'Cuenta eliminada.'};},
 fetchStaff:async()=>{},fetchRegisteredClients:async()=>{},formatError:String,...overrides};
 const api=runInNewContext(app.slice(start,end)+';({accountButtons,manageAccountFromPanel})',ctx);
 return {api,calls,ctx,button,run:(r=record,k='cliente',op='delete')=>api.manageAccountFromPanel(r,k,op,button)};
}
test('Cancelar o escribir un correo distinto no llama a Supabase',async()=>{
 for(const answer of [false,'otro@example.test',true]){const f=fixture(answer);await f.run();assert.equal(f.calls.length,1);assert.equal(f.calls[0][1].expected,record.correo);}
});
test('El texto realmente escrito se envía al servidor después de la confirmación',async()=>{
 const f=fixture(record.correo);await f.run();assert.equal(f.calls[0][1].returnVerification,true);assert.equal(f.calls[1][1].confirmation,record.correo);assert.equal(f.calls[1][1].operation,'delete');
});
test('No gestionar administradores, usuarios sin permisos ni cuentas pendientes',async()=>{
 for(const opts of [{staffRole:'operador'},{logged:false}]){const f=fixture(record.correo,opts);await f.run();assert.equal(f.calls.length,0);}
 const f=fixture(record.correo);await f.run({...record,revision:true});await f.run({...record,rol:'administrador'},'operador');assert.equal(f.calls.length,0);assert.doesNotMatch(f.api.accountButtons({...record,rol:'administrador'},'operador'),/Eliminar/);
});
test('Las dos plantillas tienen columna Acciones y comparten JavaScript',()=>{
 assert.equal(app,read('static/sefel/js/app.js'));
 for(const p of ['frontend_estatico/index.html','core/templates/core/index.html'])assert.match(read(p),/<th>Cuenta<\/th><th>RUT<\/th><th>Acciones<\/th>/);
 assert.match(app,/finish\(returnVerification&&double\?input.value:true\)/);
});
