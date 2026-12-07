import {createClient} from 'npm:@supabase/supabase-js@2';
import {json,getCors,isAllowedOrigin,getAdminClient} from '../_shared/core.ts';
import {validStaffName,validStaffEmail} from '../_shared/staff-validation.ts';
import {inviteOperatorSafely} from '../_shared/staff-invitation.ts';

// Las operaciones de personal exigen una sesión real de administrador.
export async function handleStaffManagementRequest(
 req:Request,
 injectedClient?:ReturnType<typeof createClient>
):Promise<Response>{
 const cors=getCors(req);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'Método no permitido'},405,cors);
 if(!isAllowedOrigin(req))return json({error:'Origen no autorizado'},403,cors);
 try{
  const authHeader=req.headers.get('authorization')||'';
  const token=authHeader.startsWith('Bearer ')?authHeader.slice(7):'';
  if(!token)return json({error:'Inicia sesión primero.'},401,cors);
  const sup=injectedClient??getAdminClient(createClient);
  const {data:{user},error:authError}=await sup.auth.getUser(token);
  if(authError||!user)return json({error:'Sesión inválida.'},401,cors);
  const {data:profile,error:staffError}=await sup.from('administrador').select('rol,activo').eq('id',user.id).maybeSingle();
  if(staffError||profile?.rol!=='administrador'||!profile?.activo)
   return json({error:'Solo el administrador puede gestionar operadores.'},403,cors);
  const raw=await req.text();
  if(raw.length>8192)return json({error:'Solicitud demasiado grande.'},413,cors);
  let body:Record<string,unknown>|null=null;
  try{
   const parsed:unknown=JSON.parse(raw||'null');
   if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))
    body=parsed as Record<string,unknown>;
  }catch{ return json({error:'Solicitud JSON inválida.'},400,cors); }
  if(!body)return json({error:'Datos inválidos.'},400,cors);
  if(body.action==='list'){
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
   const {data:existing,error:existingError}=await sup.from('administrador')
    .select('id').eq('correo',correo).maybeSingle();
   if(existingError)return json({error:'No se pudo comprobar si ya existe el operador.'},503,cors);
   if(existing)return json({error:'Este correo ya tiene una cuenta de personal.'},409,cors);
   // Solo redirigir al mismo dominio explícitamente permitido que inició la
   // invitación. Evita apuntar a producción desde una página de staging.
   const allowed=new Set([
    ...(Deno.env.get('ALLOWED_ORIGINS')||'').split(',').map(s=>s.trim()).filter(Boolean),
    'https://bryan-pb.github.io'
   ]);
   const origin=req.headers.get('origin')||'';
   if(!allowed.has(origin))
    return json({error:'Falta autorizar el dominio de invitaciones en Supabase.'},403,cors);
   const redirectTo=origin==='https://bryan-pb.github.io'
    ? origin+'/SEFEL_Django_v9/'
    : origin+'/';
   const outcome=await inviteOperatorSafely(correo,nombre,redirectTo,{
    invite:async(email,redirect)=>{
     const {data,error}=await sup.auth.admin.inviteUserByEmail(email,{redirectTo:redirect});
     return {user:data?.user||null,error};
    },
    insertProfile:async(id,email,name)=>{
     const {error}=await sup.from('administrador').insert({
      id,correo:email,nombre:name,rol:'operador',activo:true
     });
     return {error};
    },
    inspectProfiles:async(id)=>{
     const [staff,customer]=await Promise.all([
      sup.from('administrador').select('id,correo,nombre,rol,activo')
       .eq('id',id).maybeSingle(),
      sup.from('cuenta_cliente').select('user_id').eq('user_id',id).maybeSingle()
     ]);
     if(staff.error||customer.error)return null;
     return {staff:staff.data||null,customerLinked:Boolean(customer.data)};
    }
   });
   if(!outcome.ok){
    console.warn('staff-invitation',outcome.kind);
    return json({error:outcome.reason,
      requiere_revision:outcome.kind==='manual_review'},
      outcome.kind==='invite_failed'?422:503,cors);
   }
   return json({ok:true,mensaje:outcome.recovered
    ? 'Invitación enviada y perfil verificado después de un error de conexión.'
    : 'Invitación enviada al operador.'},200,cors);
  }
  if(body.action==='set_active'){
   const id=String(body.id||'');
   if(!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id))return json({error:'Identificador inválido.'},422,cors);
   if(typeof body.activo!=='boolean')return json({error:'Estado de operador inválido.'},422,cors);
   const {data:target,error:targetError}=await sup.from('administrador').select('id,rol').eq('id',id).maybeSingle();
   if(targetError)return json({error:'No se pudo verificar al operador.'},503,cors);
   if(target?.rol!=='operador')return json({error:'Solo se pueden activar o desactivar operadores.'},403,cors);
   const {data:updated,error}=await sup.from('administrador')
    .update({activo:body.activo}).eq('id',id).eq('rol','operador').select('id,activo').maybeSingle();
   if(error)throw error;
   if(!updated)return json({error:'La cuenta cambió; actualiza la lista antes de continuar.'},409,cors);
   return json({ok:true,activo:updated.activo},200,cors);
  }
  return json({error:'Operación desconocida.'},400,cors);
 }catch(e){
  console.error('staff-management',e instanceof Error?e.message:'Error inesperado');
  return json({error:'No se pudo completar la operación.'},500,cors);
 }
}
