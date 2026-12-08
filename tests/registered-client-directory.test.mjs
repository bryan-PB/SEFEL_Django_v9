import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const djangoApp=read('static/sefel/js/app.js');
const html=read('frontend_estatico/index.html');
const djangoHtml=read('core/templates/core/index.html');
const css=read('frontend_estatico/styles.css');
const sql=read('supabase/migrations/20261203_listar_cuentas_cliente_administrador.sql');

test('El encabezado de iniciar sesión se oculta solo después de autenticar',()=>{
 assert.match(html,/class="page-intro" id="account-page-intro"/);
 assert.match(djangoHtml,/class="page-intro" id="account-page-intro"/);
 assert.match(app,/\$\('account-page-intro'\)\.hidden=logged/);
 assert.match(app,/\$\('account-page-intro'\)\.hidden=false/);
 assert.match(css,/#account-page-intro\[hidden\]\{display:none!important\}/);
 assert.equal(app,djangoApp);
});

test('Tabla de clientes registrados fuera de Personal autorizado y separada del área de invitación',()=>{
 const a=html.indexOf('<h3>Personal autorizado</h3>');
 const b=html.indexOf('<h3>Invitar operador</h3>');
 const c=html.indexOf('<h3>Clientes registrados</h3>');
 assert.ok(a>0&&b>a&&c>b);
 assert.match(html,/id="registered-clients-search"/);
 assert.match(html,/id="registered-clients-body"/);
 assert.match(html,/id="registered-clients-prev"/);
 assert.match(html,/id="registered-clients-next"/);
 assert.match(html,/No incluye personas que solo enviaron una cotización/);
 assert.match(djangoHtml,/id="registered-clients-body"/);
});

test('SQL exige privilegios de administrador antes de revelar correo de Auth',()=>{
 assert.match(sql,/CREATE OR REPLACE FUNCTION public\.list_registered_clients/);
 assert.match(sql,/SECURITY DEFINER/);
 assert.match(sql,/SET search_path = ''/);
 assert.match(sql,/auth\.uid\(\)\) IS NULL OR NOT public\.is_admin\(\)/);
 assert.match(sql,/FROM public\.cuenta_cliente AS account\s+JOIN auth\.users AS auth_user ON auth_user\.id = account\.user_id/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.list_registered_clients\(text,integer,integer\)\s+FROM PUBLIC, anon, authenticated/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.list_registered_clients\(text,integer,integer\)\s+TO authenticated/);
 assert.doesNotMatch(sql,/\bFROM public\.cliente\b/);
 assert.doesNotMatch(sql,/\b(?:UPDATE|DELETE FROM|TRUNCATE)\s+public\.(?:cliente|solicitud|administrador|cuenta_cliente)/i);
});

function dirHarness({role='administrador',rows=[],error=null,demo=false,logged=true}={}){
 const elements=new Map();
 const $=id=>{
  if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',disabled:false,value:'',querySelectorAll:()=>[]});
  return elements.get(id);
 };
 const calls=[];
 const context={logged,staffRole:role,demo,registeredClientsLoadId:0,registeredClientsPage:0,registeredClientsSearch:'',
  $,
  sb:{rpc:async(name,args)=>{calls.push({name,args});return {data:rows,error};}},
  escapeHtml:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
  fdate:date=>date?'03-12-2026':'—'
 };
 const start=app.indexOf(' async function fetchRegisteredClients(){');
 const end=app.indexOf(' async function fetchStaff(){',start);
 assert.ok(start>0&&end>start);
 const fn=runInNewContext(app.slice(start,end)+';fetchRegisteredClients',context);
 return {context,$,calls,fetch:()=>fn()};
}

test('Un admin recibe nombres y correos usando solo la RPC autorizada',async()=>{
 const t=dirHarness({rows:[{nombre:'Nombre <Ejemplo>',correo:'cliente@empresa.cl',registrado_en:'2026-12-03'}]});
 await t.fetch();
 assert.equal(t.calls.length,1);
 assert.equal(t.calls[0].name,'list_registered_clients_v3');
 assert.equal(t.calls[0].args.p_limit,51);
 assert.equal(t.calls[0].args.p_offset,0);
 assert.match(t.$('registered-clients-body').innerHTML,/Nombre &lt;Ejemplo&gt;/);
 assert.match(t.$('registered-clients-body').innerHTML,/cliente@empresa\.cl/);
 assert.doesNotMatch(t.$('registered-clients-body').innerHTML,/<Ejemplo>/);
 assert.equal(t.$('registered-clients-next').disabled,true);
});

test('No se solicita el listado con operador, cliente ni visitante',async()=>{
 for(const role of ['operador','cliente','consulta']){
  const t=dirHarness({role});
  await t.fetch();
  assert.equal(t.calls.length,0);
 }
 const guest=dirHarness({logged:false});
 await guest.fetch();
 assert.equal(guest.calls.length,0);
});

test('Lista vacía es explícita y diferencia cuentas de fichas de solicitudes',async()=>{
 const t=dirHarness({rows:[]});
 await t.fetch();
 assert.match(t.$('registered-clients-body').innerHTML,/No hay cuentas de clientes registradas/);
 assert.match(t.$('registered-clients-feedback').textContent,/Las fichas de cotizaciones no aparecen aquí/);
});

test('Búsqueda y paginación ocurren del lado del servidor',async()=>{
 const t=dirHarness({rows:Array.from({length:51},(_,i)=>({nombre:'Cliente '+i,correo:'c'+i+'@empresa.cl',registrado_en:null}))});
 t.context.registeredClientsSearch='sandra';
 t.context.registeredClientsPage=2;
 await t.fetch();
 assert.equal(t.calls[0].args.p_search,'sandra');
 assert.equal(t.calls[0].args.p_offset,100);
 assert.equal(t.$('registered-clients-prev').disabled,false);
 assert.equal(t.$('registered-clients-next').disabled,false);
 assert.match(t.$('registered-clients-page-label').textContent,/Mostrando 101–150/);
});

test('Errores se presentan sin mostrar datos privados',async()=>{
 const t=dirHarness({error:{message:'Sin permiso'}});
 await t.fetch();
 assert.match(t.$('registered-clients-feedback').textContent,/Sin permiso/);
 assert.doesNotMatch(t.$('registered-clients-body').innerHTML,/@/);
});

test('El navegador consulta la RPC exclusivamente al abrir Usuarios como admin',()=>{
 assert.match(app,/if\(tab==='usuarios'\)\{[\s\S]*?fetchRegisteredClients\(\)/);
 assert.match(app,/if\(!logged\|\|staffRole!=='administrador'\)return/);
 assert.match(app,/for\(const \[id,delta\] of \[\['registered-clients-prev',-1\],\['registered-clients-next',1\]\]/);
});


test('La lista distingue confirmación pendiente y cuenta confirmada con RPC v2',async()=>{
 const t=dirHarness({rows:[
  {nombre:'Cliente pendiente',correo:'pendiente@example.test',registrado_en:'2026-12-03',confirmado:false},
  {nombre:'Cliente confirmado',correo:'confirmado@example.test',registrado_en:'2026-12-03',confirmado:true}
 ]});
 await t.fetch();
 const html=t.$('registered-clients-body').innerHTML;
 assert.match(html,/Pendiente de confirmación/);
 assert.match(html,/Confirmada/);
 assert.equal(t.calls[0].name,'list_registered_clients_v3');
});
