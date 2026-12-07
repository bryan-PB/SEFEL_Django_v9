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
function fakeActions(overrides={}){
 const calls={invite:0,insert:0,lookup:0,profiles:0,delete:0};
 const actions={
  now:()=>now,
  invite:async()=>{calls.invite++;return {user:account(),error:null};},
  insertProfile:async()=>{calls.insert++;return {error:null};},
  getById:async()=>{calls.lookup++;return {user:account(),error:null};},
  hasAnyProfile:async()=>{calls.profiles++;return false;},
  deleteNewInvite:async()=>{calls.delete++;return true;},
  ...overrides
 };
 return {actions,calls,run:()=>inviteOperatorSafely(email,name,'https://sefel.test/',actions)};
}
test('invitación normal crea perfil y nunca borra usuarios',async()=>{
 const t=fakeActions();
 assert.deepEqual(await t.run(),{ok:true,userId:id});
 assert.equal(t.calls.insert,1);
 assert.equal(t.calls.lookup,0);
 assert.equal(t.calls.delete,0);
});
test('fallo de Auth no intenta asociar ni eliminar cuentas',async()=>{
 const t=fakeActions({invite:async()=>({user:null,error:{message:'Ya existe'}})});
 const result=await t.run();
 assert.equal(result.ok,false);
 assert.equal(result.kind,'invite_failed');
 assert.equal(t.calls.insert,0);
 assert.equal(t.calls.delete,0);
});
test('fallo de perfil puede compensar solamente una invitación nueva sin usos ni vínculos',async()=>{
 const t=fakeActions({insertProfile:async()=>({error:{message:'Error PostgreSQL'}})});
 const result=await t.run();
 assert.equal(result.kind,'rolled_back');
 assert.equal(t.calls.lookup,1);
 assert.equal(t.calls.profiles,1);
 assert.equal(t.calls.delete,1);
});
test('no elimina cuenta ya confirmada ni iniciada',async()=>{
 for(const field of ['email_confirmed_at','last_sign_in_at']){
  const t=fakeActions({
   insertProfile:async()=>({error:{message:'Fallo DB'}}),
   getById:async()=>({user:{...account(),[field]:new Date(now).toISOString()},error:null})
  });
  assert.equal((await t.run()).kind,'manual_review');
  assert.equal(t.calls.delete,0);
 }
});
test('no elimina usuarios anteriores a la invitación actual',async()=>{
 const t=fakeActions({
  insertProfile:async()=>({error:{message:'Fallo DB'}}),
  getById:async()=>({user:{...account(),created_at:new Date(now-3600000).toISOString()},error:null})
 });
 assert.equal((await t.run()).kind,'manual_review');
 assert.equal(t.calls.delete,0);
});
test('no elimina clientes, personal ya registrado o cuando no se pueden comprobar ambos perfiles',async()=>{
 for(const linked of [true,null]){
  const t=fakeActions({
   insertProfile:async()=>({error:new Error('Fallo DB')}),
   hasAnyProfile:async()=>linked
  });
  assert.equal((await t.run()).kind,'manual_review');
  assert.equal(t.calls.delete,0);
 }
});
test('no elimina si Auth devuelve identidad distinta, sin invitación o correo diferente',async()=>{
 const mismatches=[
  {...account(),email:'otro@ejemplo.test'},
  {...account(),invited_at:null},
  {...account(),id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}
 ];
 for(const mismatched of mismatches){
  const t=fakeActions({
   insertProfile:async()=>({error:{message:'Fallo DB'}}),
   getById:async()=>({user:mismatched,error:null})
  });
  assert.equal((await t.run()).kind,'manual_review');
  assert.equal(t.calls.delete,0);
 }
});
test('fallo durante limpieza se reporta para intervención manual',async()=>{
 const t=fakeActions({
  insertProfile:async()=>({error:{message:'Fallo DB'}}),
  deleteNewInvite:async()=>false
 });
 assert.equal((await t.run()).kind,'manual_review');
});
test('Edge exige administrador activo, evita borrar cuentas de cliente y valida cambios',()=>{
 const code=readFileSync(new URL('../supabase/functions/staff-management/index.ts',import.meta.url),'utf8');
 assert.match(code,/getUser\(token\)/);
 assert.match(code,/profile\?\.rol!=='administrador'\|\|!profile\?\.activo/);
 assert.match(code,/inviteOperatorSafely\(/);
 assert.match(code,/sup\.from\('cuenta_cliente'\).*?\.select\('user_id'\)/);
 assert.match(code,/sup\.auth\.admin\.getUserById\(id\)/);
 assert.match(code,/sup\.auth\.admin\.deleteUser\(id\)/);
 assert.match(code,/requiere_revision:outcome\.kind==='manual_review'/);
 assert.match(code,/typeof body\.activo!=='boolean'/);
 assert.match(code,/update\(\{activo:body\.activo\}\).*?\.select\('id,activo'\)\.maybeSingle\(\)/s);
});


test('no concede perfil a un usuario preexistente aunque Auth lo devuelva con éxito',async()=>{
 const prior=new Date(now-2*60*60*1000).toISOString();
 const t=fakeActions({
  invite:async()=>({user:{...account(),created_at:prior},error:null})
 });
 assert.equal((await t.run()).kind,'manual_review');
 assert.equal(t.calls.insert,0);
 assert.equal(t.calls.delete,0);
});

test('no concede perfil si Auth no confirma una invitación reciente',async()=>{
 const t=fakeActions({
  invite:async()=>({user:{...account(),invited_at:null},error:null})
 });
 assert.equal((await t.run()).kind,'manual_review');
 assert.equal(t.calls.insert,0);
 assert.equal(t.calls.delete,0);
});

test('errores de JSON y dominios no autorizados se rechazan explícitamente',()=>{
 const code=readFileSync(new URL('../supabase/functions/staff-management/index.ts',import.meta.url),'utf8');
 assert.match(code,/Solicitud JSON inválida/);
 assert.match(code,/if\(raw\.length>8192\)/);
 assert.match(code,/if\(!allowed\.has\(origin\)\)/);
 assert.match(code,/redirectTo=origin==='https:\/\/bryan-pb\.github\.io'/);
 assert.doesNotMatch(code,/if\(!allowed\.includes\('https:\/\/sefel-django-v9\.netlify\.app'\)\)/);
});
