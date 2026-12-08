import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
function fixture({role='administrador',confirm=true}={}){
 const nodes=new Map(),rows=[{id:'estructuras',nombre:'Estructuras metálicas',descripcion:'Fabricación y montaje de estructuras.',activo:true,custom:false},{id:'otro',nombre:'Otro servicio',descripcion:'Otros servicios técnicos disponibles.',activo:true,custom:false}];
 const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',hidden:false,disabled:false,reset(){},focus(){}});return nodes.get(id);};
 const ctx={$,logged:true,staffRole:role,staffAccessEpoch:1,editingServiceId:null,editingServiceEpoch:-1,serviceWriteInFlight:false,demo:true,data:{services:rows},currentServices:()=>rows,V:{t:s=>s.trim(),service:()=>({}),uniqueNameKey:s=>s.toLowerCase()},all:()=>[],escapeHtml:String,confirmDestructiveAction:async()=>confirm,showSefelDialog:async()=>confirm,setFeedbackErrors:()=>{},refreshServiceCatalog:()=>{},persist:()=>{},formatError:e=>e.message};
 const start=app.indexOf(' function renderServiceManager('),end=app.indexOf(' function setRoleControls(',start);
 const api=runInNewContext(app.slice(start,end)+';({renderServiceManager,changeServiceStatus,addService})',ctx);return {rows,ctx,api,$};
}
test('Administrador puede editar y retirar servicios base; se pueden reactivar',async()=>{
 const f=fixture();f.api.renderServiceManager();assert.match(f.$('service-admin-list').innerHTML,/data-edit-service="estructuras"/);assert.match(f.$('service-admin-list').innerHTML,/data-delete-service="estructuras"/);
 f.ctx.editingServiceId='estructuras';f.ctx.editingServiceEpoch=1;f.$('service-new-name').value='Montaje industrial';f.$('service-new-desc').value='Descripción de montaje de estructuras.';
 await f.api.addService({preventDefault(){}});assert.equal(f.rows[0].nombre,'Montaje industrial');
 await f.api.changeServiceStatus('estructuras',false);assert.equal(f.rows[0].activo,false);assert.equal(f.rows.length,2);f.api.renderServiceManager();assert.match(f.$('service-admin-list').innerHTML,/data-restore-service="estructuras"/);
 await f.api.changeServiceStatus('estructuras',true);assert.equal(f.rows[0].activo,true);
});
test('Cancelar confirmación, operador y sesión cambiada impiden modificar',async()=>{
 for(const opts of [{confirm:false},{role:'operador'}]){const f=fixture(opts);await f.api.changeServiceStatus('estructuras',false);assert.equal(f.rows[0].activo,true);}
 const f=fixture();f.ctx.confirmDestructiveAction=async()=>{f.ctx.staffAccessEpoch++;return true;};await f.api.changeServiceStatus('estructuras',false);assert.equal(f.rows[0].activo,true);
});
test('Plantillas sincronizadas y no hay DELETE físico de servicios',()=>{
 assert.equal(app,read('static/sefel/js/app.js'));for(const p of ['frontend_estatico/index.html','core/templates/core/index.html'])assert.match(read(p),/id="service-form-title"/);
 assert.doesNotMatch(app,/from\('servicio'\)\.delete\(/);assert.match(app,/await op.select\('id'\).single\(\)/);
});
