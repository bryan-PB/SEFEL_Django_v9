import {createClient} from 'npm:@supabase/supabase-js@2';
import {json,getCors,isAllowedOrigin,getAdminClient,rutNormalized} from '../_shared/core.ts';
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
   const {data:managed,error:managedError}=await scoped.rpc('list_staff_management_v4',{p_search:'',p_limit:51,p_offset:0});
   if(!managedError)return json({ok:true,usuarios:managed||[],gestion_cuentas:true},200,cors);
   if(managedError.code!=='PGRST202')throw managedError;
   const {data:previous,error:previousError}=await scoped.rpc('list_staff_management_v3',{p_search:'',p_limit:51,p_offset:0});
   if(!previousError)return json({ok:true,usuarios:previous||[],gestion_cuentas:true},200,cors);
   if(previousError.code!=='PGRST202')throw previousError;
   const {data,error}=await sup.from('administrador').select('id,nombre,correo,rol,activo,creado_en').order('creado_en',{ascending:true});
   if(error)throw error;
   return json({ok:true,usuarios:data||[]},200,cors);
  }
  if(body.action==='invite'){
   const correo=String(body.correo||'').trim().toLowerCase();
   const nombre=String(body.nombre||'').trim().replace(/\s+/g,' ');
   const rut=rutNormalized(body.rut);
   if(!validStaffEmail(correo))
    return json({error:'Ingresa un correo válido.'},422,cors);
   if(!validStaffName(nombre))
    return json({error:'Ingresa nombre y apellido válidos.'},422,cors);
   if(!rut)
    return json({error:'Ingresa un RUT chileno válido, con dígito verificador.'},422,cors);
   const {data:existing}=await sup.from('administrador').select('id').eq('correo',correo).maybeSingle();
   if(existing)return json({error:'Este correo ya tiene una cuenta de personal.'},409,cors);
   const {data:rutAvailable,error:rutCheckError}=await sup.rpc('sefel_rut_disponible',{p_rut:rut,p_actor:user.id});
   if(rutCheckError?.code==='55000')
    return json({error:'Antes de invitar, completa el RUT de las cuentas activas que aparecen pendientes en el directorio.'},409,cors);
   if(rutCheckError)throw rutCheckError;
   if(rutAvailable!==true)return json({error:'Este RUT ya está asociado a una cuenta SEFEL. No se puede invitar con otro correo.'},409,cors);
   const allowed=(Deno.env.get('ALLOWED_ORIGINS')||'').split(',').map(s=>s.trim());
   if(!allowed.includes('https://sefel-django-v9.netlify.app'))
    return json({error:'Falta autorizar el dominio público en Supabase.'},503,cors);
   const origin=req.headers.get('origin')||'';
   const redirectTo=origin==='https://bryan-pb.github.io'?'https://bryan-pb.github.io/SEFEL_Django_v9/':'https://sefel-django-v9.netlify.app/';
   const {data:invited,error:inviteError}=await sup.auth.admin.inviteUserByEmail(correo,{
    redirectTo,
    data:{rut_persona:rut,sefel_tipo_cuenta:'operador',nombre_persona:nombre}
   });
   if(inviteError||!invited.user){
    const detail=String(inviteError?.message||'').toLowerCase();
    const duplicate=/already|exists|duplicate|23505|identity|rut/.test(detail);
    return json({error:duplicate?'El correo o RUT ya está asociado a una cuenta SEFEL.':'No fue posible enviar la invitación. Comprueba Supabase Auth y vuelve a intentarlo.'},duplicate?409:422,cors);
   }
   const {error:insertError}=await sup.from('administrador').insert({id:invited.user.id,correo,nombre,rol:'operador',activo:true});
   if(insertError){
    const cleanup=await sup.auth.admin.deleteUser(invited.user.id);
    if(cleanup.error)return json({error:'La invitación se creó, pero no se pudo completar el perfil. La cuenta requiere revisión administrativa.',requiere_revision:true},503,cors);
    if(insertError.code==='23505')return json({error:'El correo o RUT ya está asociado a una cuenta SEFEL.'},409,cors);
    throw insertError;
   }
   return json({ok:true,mensaje:'Invitación enviada al operador. El RUT quedó reservado para esta cuenta.'},200,cors);
  }
  if(body.action==='assign_rut'){
   const id=typeof body.id==='string'?body.id:'';
   const kind=body.kind;
   const rut=rutNormalized(body.rut);
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      ||!['personal','cliente'].includes(kind)||!rut)
    return json({error:'Cuenta o RUT inválido. Revisa el dato e inténtalo nuevamente.'},422,cors);
   const {error}=await sup.rpc('sefel_asignar_rut_cuenta',{p_user_id:id,p_rut:rut,p_actor:user.id});
   if(error){
    const code=error.code;
    const status=code==='42501'?403:code==='23505'?409:code==='55000'?409:code==='22023'?422:503;
    const message=code==='23505'?'Ese RUT ya está asociado a otra cuenta SEFEL.':
     code==='55000'?'La cuenta ya tiene otro RUT registrado. Solicita una revisión administrativa.':
     code==='22023'?'No se encontró una cuenta válida o el RUT no tiene un formato correcto.':
     code==='42501'?'No tienes autorización para completar esta cuenta.':
     'No se pudo guardar el RUT. Intenta nuevamente.';
    return json({error:message},status,cors);
   }
   return json({ok:true,mensaje:'RUT registrado de forma privada. La cuenta queda protegida contra registros duplicados.'},200,cors);
  }
  if(body.action==='set_active'||body.action==='manage_account')return await manageAccount(sup,user.id,body,cors);
  return json({error:'Operación desconocida.'},400,cors);
 }catch(e){
  console.error('staff-management',e instanceof Error?e.message:'Error inesperado');
  return json({error:'No se pudo completar la operación.'},500,cors);
 }
});
