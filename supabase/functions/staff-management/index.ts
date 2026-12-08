import {createClient} from 'npm:@supabase/supabase-js@2';
import {json,getCors,isAllowedOrigin,getAdminClient} from '../_shared/core.ts';
import {manageAccount} from './account-actions.ts';
import {validStaffName,validStaffEmail} from '../_shared/staff-validation.ts';

// Las operaciones de personal exigen una sesión real de administrador.
Deno.serve(async(req:Request)=>{
 const cors=getCors(req);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'Método no permitido'},405,cors);
 if(!isAllowedOrigin(req))return json({error:'Origen no autorizado'},403,cors);
 try{
  const authHeader=req.headers.get('authorization')||'';
  const token=authHeader.startsWith('Bearer ')?authHeader.slice(7):'';
  if(!token)return json({error:'Inicia sesión primero.'},401,cors);
  const sup=getAdminClient(createClient);
  const {data:{user},error:authError}=await sup.auth.getUser(token);
  if(authError||!user)return json({error:'Sesión inválida.'},401,cors);
  const {data:profile,error:staffError}=await sup.from('administrador').select('rol,activo').eq('id',user.id).maybeSingle();
  if(staffError||profile?.rol!=='administrador'||!profile?.activo)
   return json({error:'Solo el administrador puede gestionar operadores.'},403,cors);
  const scoped=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:allowed,error:allowedError}=await scoped.rpc('is_admin');
  if(allowedError||allowed!==true)return json({error:'Sesión administrativa no autorizada.'},403,cors);
  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=='object')return json({error:'Datos inválidos.'},400,cors);
  if(body.action==='list'){
   const {data:managed,error:managedError}=await scoped.rpc('list_staff_management_v2');
   if(!managedError)return json({ok:true,usuarios:managed||[],gestion_cuentas:true},200,cors);
   if(managedError.code!=='PGRST202')throw managedError;
   const {data,error}=await sup.from('administrador').select('id,nombre,correo,rol,activo,creado_en').order('creado_en',{ascending:true});
   if(error)throw error;
   return json({ok:true,usuarios:data||[]},200,cors);
  }
  if(body.action==='invite'){
   const correo=String(body.correo||'').trim().toLowerCase();
   const nombre=String(body.nombre||'').trim().replace(/\s+/g,' ');
   if(!validStaffEmail(correo))
    return json({error:'Ingresa un correo válido.'},422,cors);
   if(!validStaffName(nombre))
    return json({error:'Ingresa nombre y apellido válidos.'},422,cors);
   const {data:existing}=await sup.from('administrador').select('id').eq('correo',correo).maybeSingle();
   if(existing)return json({error:'Este correo ya tiene una cuenta de personal.'},409,cors);
   const allowed=(Deno.env.get('ALLOWED_ORIGINS')||'').split(',').map(s=>s.trim());
   if(!allowed.includes('https://sefel-django-v9.netlify.app'))
    return json({error:'Falta autorizar el dominio público en Supabase.'},503,cors);
   const origin=req.headers.get('origin')||'';
   const redirectTo=origin==='https://bryan-pb.github.io'?'https://bryan-pb.github.io/SEFEL_Django_v9/':'https://sefel-django-v9.netlify.app/';
   const {data:invited,error:inviteError}=await sup.auth.admin.inviteUserByEmail(correo,{redirectTo});
   if(inviteError||!invited.user)return json({error:'No fue posible enviar la invitación. Comprueba Supabase Auth.'},422,cors);
   const {error:insertError}=await sup.from('administrador').insert({id:invited.user.id,correo,nombre,rol:'operador',activo:true});
   if(insertError)throw insertError;
   return json({ok:true,mensaje:'Invitación enviada al operador.'},200,cors);
  }
  if(body.action==='set_active'||body.action==='manage_account')return await manageAccount(sup,user.id,body,cors);
  return json({error:'Operación desconocida.'},400,cors);
 }catch(e){
  console.error('staff-management',e instanceof Error?e.message:'Error inesperado');
  return json({error:'No se pudo completar la operación.'},500,cors);
 }
});
