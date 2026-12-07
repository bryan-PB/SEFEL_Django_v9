// Compensación segura ante un fallo entre Auth e inserción del perfil de operador.
// No modifica usuarios preexistentes ni elimina cuentas clientes.
// Independiente de Supabase SDK para poder probar los distintos fallos sin red.
export type InvitedAccount={
 id:string;
 email?:string|null;
 created_at?:string;
 invited_at?:string|null;
 email_confirmed_at?:string|null;
 last_sign_in_at?:string|null;
};
export type StaffInvitationResult=
 | {ok:true;userId:string}
 | {ok:false;kind:'invite_failed'|'manual_review'|'rolled_back';reason:string};

export type StaffInvitationActions={
 invite:(email:string,redirectTo:string)=>Promise<{user:InvitedAccount|null;error:unknown}>;
 insertProfile:(userId:string,email:string,name:string)=>Promise<{error:unknown}>;
 getById:(userId:string)=>Promise<{user:InvitedAccount|null;error:unknown}>;
 // Devuelve null si NO fue posible comprobar ambas tablas: no borra en ese caso.
 hasAnyProfile:(userId:string)=>Promise<boolean|null>;
 deleteNewInvite:(userId:string)=>Promise<boolean>;
 now?:()=>number;
};

function sameEmail(a:unknown,b:string):boolean{
 return typeof a==='string'&&a.trim().toLowerCase()===b.trim().toLowerCase();
}

export async function inviteOperatorSafely(
 email:string,name:string,redirectTo:string,actions:StaffInvitationActions
):Promise<StaffInvitationResult>{
 const started=(actions.now||Date.now)();
 const invitation=await actions.invite(email,redirectTo);
 if(invitation.error)return {ok:false,kind:'invite_failed',
  reason:'Auth no pudo enviar la invitación. Comprueba si ya existe una cuenta con ese correo.'};
 const created=invitation.user;
 if(!created?.id||!sameEmail(created.email,email))
  return {ok:false,kind:'manual_review',
   reason:'Auth devolvió una cuenta inesperada. No se cambió ningún perfil; revisa la invitación.'};

 try{
  const result=await actions.insertProfile(created.id,email,name);
  if(!result.error)return {ok:true,userId:created.id};
 }catch(_){
  // Error de red o inserción desconocida: comprobar de nuevo antes de cualquier limpieza.
 }

 // Un fallo de DB NO permite eliminar un usuario preexistente de Auth.
 // La única compensación autorizada es el usuario recién creado por esta invitación,
 // nunca confirmado, nunca usado y sin perfiles asociados.
 try{
  const lookup=await actions.getById(created.id);
  const actual=lookup.user;
  const createdAt=Date.parse(actual?.created_at||'');
  const recent=Number.isFinite(createdAt)&&createdAt>=started-5000
   &&createdAt<=(actions.now||Date.now)()+5000;
  const safe= !lookup.error&&actual?.id===created.id&&sameEmail(actual.email,email)
   &&recent && Boolean(actual.invited_at)
   &&!actual.email_confirmed_at&&!actual.last_sign_in_at;
  if(safe&&await actions.hasAnyProfile(created.id)===false){
   if(await actions.deleteNewInvite(created.id)){
    return {ok:false,kind:'rolled_back',
     reason:'No se completó el perfil del operador y se anuló la cuenta recién invitada. Puedes intentar de nuevo.'};
   }
  }
 }catch(_){
  // Si no se puede comprobar el estado, jamás borrar al usuario de Auth.
 }
 return {ok:false,kind:'manual_review',
  reason:'La invitación puede haberse enviado, pero el perfil no se pudo confirmar. Revisa Auth y Personal autorizado antes de volver a invitar.'};
}
