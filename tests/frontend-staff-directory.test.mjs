import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
function fixture(role='administrador'){
 const nodes=new Map(),calls=[],rows=Array.from({length:27},(_,i)=>({id:String(i),nombre:'Operador '+i,correo:'qa'+i+'@example.test',rol:'operador',activo:true}));
 const $=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',disabled:false});return nodes.get(id);};
 const context={$,logged:true,staffRole:role,staffAccessEpoch:1,staffLoadId:0,staffPage:0,staffSearch:'',staffRecords:[],demo:false,
 sb:{rpc:async(name,args)=>{calls.push({name,args});return {data:rows.filter(r=>!args.p_search||r.nombre.toLowerCase().includes(args.p_search.toLowerCase())).slice(args.p_offset,args.p_offset+args.p_limit),error:null};}},
 escapeHtml:String,accountState:()=> 'Activa',identityRutEditor:()=>'<span>RUT</span>',accountButtons:()=>'<button>Editar</button>',bindAccountButtons:()=>{},bindIdentityRutForms:()=>{}};
 const a=app.indexOf(' async function fetchStaff(){'),b=app.indexOf(' function validateStaffField',a);
 const load=runInNewContext(app.slice(a,b)+';fetchStaff',context);
 return {load,context,calls,$};
}
test('Personal: diez por página, búsqueda en servidor, siguiente y anterior',async()=>{
 const f=fixture();await f.load();assert.equal(f.calls[0].name,'list_staff_management_v4');assert.equal(f.calls[0].args.p_limit,11);assert.equal(f.context.staffRecords.length,10);assert.equal(f.$('staff-next').disabled,false);
 f.context.staffPage=2;await f.load();assert.equal(f.calls[1].args.p_offset,20);assert.equal(f.context.staffRecords.length,7);assert.equal(f.$('staff-next').disabled,true);assert.match(f.$('staff-page-label').textContent,/21–27/);
 f.context.staffSearch='operador 12';f.context.staffPage=0;await f.load();assert.equal(f.calls[2].args.p_search,'operador 12');assert.equal(f.context.staffRecords.length,1);
});
test('No consulta sin autorización y descarta respuesta después de cierre de sesión',async()=>{
 const f=fixture('operador');await f.load();assert.equal(f.calls.length,0);
 const g=fixture();let resolve;g.context.sb.rpc=()=>new Promise(r=>resolve=r);const pending=g.load();g.context.logged=false;g.context.staffAccessEpoch++;resolve({data:[{nombre:'privado'}],error:null});await pending;assert.doesNotMatch(g.$('staff-list').innerHTML,/privado/);
});
test('Las páginas vacías por eliminación vuelven a la primera',async()=>{
 const f=fixture();f.context.staffPage=4;await f.load();assert.equal(f.context.staffPage,0);assert.equal(f.context.staffRecords.length,10);
});
test('Plantillas sincronizadas y limpieza de búsqueda privada al salir',()=>{
 assert.equal(app,read('static/sefel/js/app.js'));for(const p of ['frontend_estatico/index.html','core/templates/core/index.html'])for(const id of ['staff-search','staff-search-form','staff-prev','staff-next','staff-page-label'])assert.ok(read(p).includes('id="'+id+'"'));
 assert.match(app,/staffLoadId\+\+;staffPage=0;staffSearch=''/);
});
