import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inviteOperatorSafely} from '../supabase/functions/_shared/staff-invitation.ts';

const now=Date.parse('2026-12-07T15:00:00.000Z');
const email='operador@ejemplo.test';
const name='Carolina Soto';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const account=()=>({
 id,email,created_at:new Date(now-1000).toISOString(),
 invited_at:new Date(now).toISOString(),
 email_confirmed_at:null,last_sign_in_at:null
});
const profile=()=>({id,correo:email,nombre:name,rol:'operador',activo:true});
const empty=()=>({staff:null,customerLinked:false});
function mock(options={}){
 const calls={invite:0,insert:0,inspect:0};
 const callbacks={
  now:()=>now,
  invite:async()=>{calls.invite++;return {user:account(),error:null};},
  inspectProfiles:async()=>{calls.inspect++;return empty();},
  insertProfile:async()=>{calls.insert++;return {error:null};},
  ...options
 };
 return {calls,run:()=>inviteOperatorSafely(email,name,'https://staging.sefel.test/',callbacks)};
}

test('un Auth realmente nuevo sin perfiles recibe solo rol operador',async()=>{
 const t=mock();
 assert.deepEqual(await t.run(),{ok:true,userId:id});
 assert.equal(t.calls.inspect,1);
 assert.equal(t.calls.insert,1);
});
test('error conocido de Auth no inserta perfil ni borra cuentas',async()=>{
 const t=mock({invite:async()=>({user:null,error:{message:'Duplicado'}})});
 const r=await t.run();
 assert.equal(r.kind,'invite_failed');
 assert.equal(t.calls.inspect,0);
 assert.equal(t.calls.insert,0);
});
test('timeout de Auth es estado ambiguo y requiere revisión manual',async()=>{
 const t=mock({invite:async()=>{throw Error('timeout');}});
 assert.equal((await t.run()).kind,'manual_review');
 assert.equal(t.calls.insert,0);
});
test('timeout tras insertar perfil se recupera verificando usuario, correo, nombre, rol y estado',async()=>{
 let inspected=0;
 const t=mock({
  insertProfile:async()=>{throw Error('respuesta perdida');},
  inspectProfiles:async()=>{
   inspected++;
   return inspected===1?empty():{staff:profile(),customerLinked:false};
  }
 });
 assert.deepEqual(await t.run(),{ok:true,userId:id,recovered:true});
 assert.equal(t.calls.insert,0);
 assert.equal(inspected,2);
});
test('error devuelto por PostgreSQL permite recuperar perfil realmente insertado',async()=>{
 let count=0;
 const t=mock({
  insertProfile:async()=>({error:{message:'Error inesperado'}}),
  inspectProfiles:async()=>++count===1?empty():{staff:profile(),customerLinked:false}
 });
 assert.equal((await t.run()).recovered,true);
 assert.equal(count,2);
});
test('si la base no registró perfil, se marca revisión sin borrar Auth',async()=>{
 let count=0;
 const t=mock({
  insertProfile:async()=>{throw Error('error de red');},
  inspectProfiles:async()=>{count++;return empty();}
 });
 assert.equal((await t.run()).kind,'manual_review');
 assert.equal(count,2);
});
test('un cliente o miembro del personal preexistente nunca recibe un nuevo rol',async()=>{
 for(const state of [
  {staff:null,customerLinked:true},
  {staff:profile(),customerLinked:false}
 ]){
  const t=mock({inspectProfiles:async()=>state});
  assert.equal((await t.run()).kind,'manual_review');
  assert.equal(t.calls.insert,0);
 }
});
test('fallo de inspección de perfiles antes de insertar impide conceder permisos',async()=>{
 const cases=[
  async()=>null,
  async()=>{throw Error('database indisponible');}
 ];
 for(const inspectProfiles of cases){
  const t=mock({inspectProfiles});
  assert.equal((await t.run()).kind,'manual_review');
  assert.equal(t.calls.insert,0);
 }
});
test('un perfil encontrado tras error debe coincidir exactamente',async()=>{
 const differing=[
  {...profile(),correo:'otro@example.test'},
  {...profile(),nombre:'Nombre Distinto'},
  {...profile(),rol:'administrador'},
  {...profile(),activo:false},
  {...profile(),id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}
 ];
 for(const staff of differing){
  let count=0;
  const t=mock({
   insertProfile:async()=>({error:'error desconocido'}),
   inspectProfiles:async()=>++count===1?empty():{staff,customerLinked:false}
  });
  assert.equal((await t.run()).kind,'manual_review');
 }
});
test('aunque se haya registrado el perfil, no acepta vínculos simultáneos a cliente',async()=>{
 let count=0;
 const t=mock({
  insertProfile:async()=>({error:'timeout'}),
  inspectProfiles:async()=>++count===1?empty():{staff:profile(),customerLinked:true}
 });
 assert.equal((await t.run()).kind,'manual_review');
});
test('cuentas antiguas, confirmadas, utilizadas o sin invitación nunca obtienen rol',async()=>{
 const cases=[
  {...account(),created_at:new Date(now-600000).toISOString()},
  {...account(),email_confirmed_at:new Date(now).toISOString()},
  {...account(),last_sign_in_at:new Date(now).toISOString()},
  {...account(),invited_at:null},
  {...account(),email:'otro@example.test'}
 ];
 for(const user of cases){
  const t=mock({invite:async()=>({user,error:null})});
  assert.equal((await t.run()).kind,'manual_review');
  assert.equal(t.calls.insert,0);
 }
});
test('no existe ningún borrado automático de cuentas Auth en el flujo de invitaciones',()=>{
 const helper=readFileSync(new URL('../supabase/functions/_shared/staff-invitation.ts',import.meta.url),'utf8');
 const edge=readFileSync(new URL('../supabase/functions/staff-management/handler.ts',import.meta.url),'utf8');
 assert.doesNotMatch(helper,/deleteNewInvite|deleteUser\(/);
 assert.doesNotMatch(edge,/auth\.admin\.deleteUser\(/);
 assert.match(edge,/inspectProfiles:async\(id\)/);
 assert.match(edge,/from\('cuenta_cliente'\)/);
 assert.match(edge,/outcome\.recovered/);
 assert.match(edge,/profile\?\.rol!=='administrador'\|\|!profile\?\.activo/);
});
test('errores mal formados y redirecciones externas se rechazan',()=>{
 const edge=readFileSync(new URL('../supabase/functions/staff-management/handler.ts',import.meta.url),'utf8');
 assert.match(edge,/Solicitud JSON inválida/);
 assert.match(edge,/if\(raw\.length>8192\)/);
 assert.match(edge,/if\(!allowed\.has\(origin\)\)/);
 assert.match(edge,/redirectTo=origin==='https:\/\/bryan-pb\.github\.io'/);
 assert.match(edge,/typeof body\.activo!=='boolean'/);
});


test('la interfaz comunica la revisión manual y evita reintentos peligrosos',()=>{
 const app=readFileSync(new URL('../frontend_estatico/app.js',import.meta.url),'utf8');
 const django=readFileSync(new URL('../static/sefel/js/app.js',import.meta.url),'utf8');
 assert.equal(app,django);
 assert.match(app,/failure\.reviewRequired=desc\?\.requiere_revision===true/);
 assert.match(app,/No vuelvas a invitar ese correo hasta comprobar su estado en Supabase Auth y Personal autorizado/);
});
