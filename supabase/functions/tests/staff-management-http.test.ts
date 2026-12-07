// Pruebas HTTP de la Edge Function sin contactar Auth, PostgREST ni producción.
import {handleStaffManagementRequest} from '../staff-management/handler.ts';

const ORIGIN='https://staging.sefel.test';
const ADMIN='11111111-1111-4111-8111-111111111111';
const OP='22222222-2222-4222-8222-222222222222';

function assert(condition:unknown,message:string):asserts condition{
 if(!condition)throw Error(message);
}
function equal(actual:unknown,expected:unknown,message='Valor inesperado'){
 if(actual!==expected)throw Error(message+': '+JSON.stringify(actual)+' vs '+JSON.stringify(expected));
}
type Row=Record<string,unknown>;
type SetupOptions={
 role?:string; active?:boolean; authFailure?:boolean; inviteFailure?:boolean;
 profileInsert?:'success'|'error'|'lost-response';
};
function fakeSupabase(options:SetupOptions={}){
 const state={
  staff:[{id:ADMIN,correo:'admin@example.test',nombre:'Admin Sefel',rol:options.role??'administrador',activo:options.active??true,creado_en:'2026-12-01'}] as Row[],
  customers:[] as Row[],
  invitations:0,
  deletions:0,
  activeChanges:0,
  issued:[] as {email:string,redirectTo:string}[],
 };
 function collection(table:string):Row[]{
  return table==='administrador'?state.staff:table==='cuenta_cliente'?state.customers:[];
 }
 function query(table:string){
  const conditions:{key:string,value:unknown}[]=[];
  let updates:Row|null=null;
  const selectedRows=()=>collection(table).filter(r=>conditions.every(c=>r[c.key]===c.value));
  const q={
   select(_columns:string){return q;},
   eq(key:string,value:unknown){conditions.push({key,value});return q;},
   async maybeSingle(){
    const rows=selectedRows();
    if(updates!==null&&rows.length){
     for(const row of rows)Object.assign(row,updates);
     state.activeChanges++;
    }
    return {data:rows.length?{...rows[0]}:null,error:null};
   },
   async order(_key:string,_opts:unknown){
    return {data:selectedRows().map(row=>({...row})),error:null};
   },
   update(row:Row){updates=row;return q;},
   async insert(row:Row){
    if(table!=='administrador')throw Error('Tabla inesperada');
    if(options.profileInsert==='error')return {error:{message:'error simulado de PostgreSQL'}};
    state.staff.push({...row,creado_en:new Date().toISOString()});
    if(options.profileInsert==='lost-response')throw Error('Respuesta de PostgreSQL perdida');
    return {error:null};
   }
  };
  return q;
 }
 const client={
  auth:{
   async getUser(token:string){
    return options.authFailure||token!=='valid'
     ? {data:{user:null},error:{message:'Sesión inválida'}}
     : {data:{user:{id:ADMIN}},error:null};
   },
   admin:{
    async inviteUserByEmail(email:string,{redirectTo}:{redirectTo:string}){
     state.invitations++;state.issued.push({email,redirectTo});
     if(options.inviteFailure)return {data:{user:null},error:{message:'Invitación fallida'}};
     const now=new Date().toISOString();
     return {data:{user:{
      id:OP,email,created_at:now,invited_at:now,email_confirmed_at:null,last_sign_in_at:null
     }},error:null};
    },
    async deleteUser(_id:string){state.deletions++;throw Error('No debe invocarse deleteUser');}
   }
  },
  from:query
 };
 return {client:client as unknown as NonNullable<Parameters<typeof handleStaffManagementRequest>[1]>,state};
}
function request(body:unknown,opts:{origin?:string;authorization?:string;method?:string;raw?:string}={}){
 const method=opts.method??'POST';
 return new Request('https://edge.sefel.invalid/staff-management',{
  method,
  headers:{
   origin:opts.origin??ORIGIN,
   authorization:opts.authorization??'Bearer valid',
   'content-type':'application/json'
  },
  ...(method==='POST'?{body:opts.raw??JSON.stringify(body)}:{})
 });
}
async function call(body:unknown, options:SetupOptions={},reqOptions:Parameters<typeof request>[1]={}){
 const {client,state}=fakeSupabase(options);
 const response=await handleStaffManagementRequest(request(body,reqOptions),client);
 return {status:response.status,data:await response.json(),state};
}

Deno.test('HTTP: sin token no se consulta ni se modifica Auth',async()=>{
 const r=await call({action:'list'}, {}, {authorization:'Bearer '});
 equal(r.status,401);equal(r.state.invitations,0);
});
Deno.test('HTTP: token incorrecto devuelve 401',async()=>{
 const r=await call({action:'list'}, {authFailure:true});
 equal(r.status,401);
});
Deno.test('HTTP: operador, cliente o administrador inactivo no acceden a la gestión',async()=>{
 for(const setting of [{role:'operador'},{role:'cliente'},{active:false}]){
  const r=await call({action:'invite',nombre:'Carolina Soto',correo:'carolina@example.test'},setting);
  equal(r.status,403);equal(r.state.invitations,0);
 }
});
Deno.test('HTTP: origen externo no accede a gestión',async()=>{
 const r=await call({action:'list'},{},{origin:'https://atacante.invalid'});
 equal(r.status,403);
});
Deno.test('HTTP: administrador obtiene únicamente directorio autorizado',async()=>{
 const r=await call({action:'list'});
 equal(r.status,200);equal(r.data.usuarios.length,1);
 equal(r.data.usuarios[0].rol,'administrador');
});
Deno.test('HTTP: entrada JSON mal formada devuelve 400',async()=>{
 const r=await call(null,{}, {raw:'{"action":"invite"'});
 equal(r.status,400);equal(r.state.invitations,0);
});
Deno.test('HTTP: operador existente no se vuelve a invitar',async()=>{
 const {client,state}=fakeSupabase();
 state.staff.push({id:OP,correo:'carolina@example.test',nombre:'Carolina Soto',rol:'operador',activo:true});
 const response=await handleStaffManagementRequest(request({
  action:'invite',nombre:'Carolina Soto',correo:'carolina@example.test'
 }),client);
 equal(response.status,409);equal(state.invitations,0);
});
Deno.test('HTTP: administrador invita a operador nuevo con redirección a staging',async()=>{
 const r=await call({action:'invite',nombre:'Carolina Soto',correo:'CAROLINA@example.test'});
 equal(r.status,200);equal(r.data.ok,true);
 equal(r.state.staff.length,2);
 equal(r.state.staff[1].rol,'operador');
 equal(r.state.staff[1].activo,true);
 equal(r.state.issued[0].email,'carolina@example.test');
 equal(r.state.issued[0].redirectTo,ORIGIN+'/');
 equal(r.state.deletions,0);
});
Deno.test('HTTP: respuesta perdida tras guardar perfil reconoce invitación original',async()=>{
 const r=await call({action:'invite',nombre:'Carolina Soto',correo:'carolina@example.test'},
  {profileInsert:'lost-response'});
 equal(r.status,200);equal(r.state.staff.length,2);
 assert(String(r.data.mensaje).includes('perfil verificado'),'Debe indicar recuperación');
 equal(r.state.deletions,0);
});
Deno.test('HTTP: fallo al guardar perfil requiere revisión sin borrar usuario',async()=>{
 const r=await call({action:'invite',nombre:'Carolina Soto',correo:'carolina@example.test'},
  {profileInsert:'error'});
 equal(r.status,503);equal(r.data.requiere_revision,true);
 equal(r.state.deletions,0);
 equal(r.state.staff.length,1);
});
Deno.test('HTTP: error de Auth no concede rol',async()=>{
 const r=await call({action:'invite',nombre:'Carolina Soto',correo:'carolina@example.test'},
  {inviteFailure:true});
 equal(r.status,422);equal(r.state.staff.length,1);
});
Deno.test('HTTP: invalidar payload de activación impide modificar operadores',async()=>{
 const {client,state}=fakeSupabase();
 state.staff.push({id:OP,rol:'operador',activo:true});
 const response=await handleStaffManagementRequest(request({
  action:'set_active',id:OP,activo:'false'
 }),client);
 equal(response.status,422);equal(state.activeChanges,0);
});
Deno.test('HTTP: se puede desactivar operador; administrador no es modificable por esa acción',async()=>{
 const {client,state}=fakeSupabase();
 state.staff.push({id:OP,rol:'operador',activo:true});
 const ok=await handleStaffManagementRequest(request({action:'set_active',id:OP,activo:false}),client);
 equal(ok.status,200);equal(state.staff[1].activo,false);
 equal(state.activeChanges,1);
 const denied=await handleStaffManagementRequest(request({action:'set_active',id:ADMIN,activo:false}),client);
 equal(denied.status,403);equal(state.staff[0].activo,true);
});
Deno.test('HTTP: cuenta de cliente asociada al usuario invitado no recibe rol',async()=>{
 const {client,state}=fakeSupabase();
 state.customers.push({user_id:OP});
 const response=await handleStaffManagementRequest(request({
  action:'invite',nombre:'Carolina Soto',correo:'carolina@example.test'
 }),client);
 equal(response.status,503);
 equal((await response.json()).requiere_revision,true);
 equal(state.staff.length,1);equal(state.deletions,0);
});
