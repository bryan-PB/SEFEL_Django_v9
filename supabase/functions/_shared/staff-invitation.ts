// Invitaciones de personal: nunca borrar una cuenta Auth automáticamente.
// El envío de email y el INSERT de PostgreSQL no comparten una transacción.
// Ante un resultado ambiguo, solo se autoriza recuperar un perfil ya comprobado;
// si no se conoce el estado definitivo, se solicita revisión administrativa.
export type InvitedAccount={
 id:string;
 email?:string|null;
 created_at?:string;
 invited_at?:string|null;
 email_confirmed_at?:string|null;
 last_sign_in_at?:string|null;
};
export type StaffProfile={
 id:string;
 correo:string;
 nombre:string;
 rol:string;
 activo:boolean;
};
export type ProfileInspection={
 staff:StaffProfile|null;
 customerLinked:boolean;
};
export type StaffInvitationResult=
 | {ok:true;userId:string;recovered?:boolean}
 | {ok:false;kind:'invite_failed'|'manual_review';reason:string};

export type StaffInvitationActions={
 invite:(email:string,redirectTo:string)=>Promise<{user:InvitedAccount|null;error:unknown}>;
 insertProfile:(userId:string,email:string,name:string)=>Promise<{error:unknown}>;
 // null significa error de lectura: nunca otorgar permisos con estado incierto.
 inspectProfiles:(userId:string)=>Promise<ProfileInspection|null>;
 now?:()=>number;
};

function sameEmail(a:unknown,b:string):boolean{
 return typeof a==='string'&&a.trim().toLowerCase()===b.trim().toLowerCase();
}
function sameName(a:unknown,b:string):boolean{
 return typeof a==='string'&&a.trim().replace(/\s+/g,' ')===b.trim().replace(/\s+/g,' ');
}
function isFreshInvitation(account:InvitedAccount,email:string,started:number,now:number):boolean{
 const created=Date.parse(account.created_at||'');
 const invited=Date.parse(account.invited_at||'');
 return sameEmail(account.email,email)
  &&Number.isFinite(created)&&Number.isFinite(invited)
  &&created>=started-5000&&created<=now+5000
  &&invited>=started-5000&&invited<=now+5000
  &&!account.email_confirmed_at&&!account.last_sign_in_at;
}
function verifiedProfile(
 current:ProfileInspection|null,userId:string,email:string,name:string
):boolean{
 const staff=current?.staff;
 return current?.customerLinked===false&&Boolean(staff)
  &&staff?.id===userId&&sameEmail(staff.correo,email)
  &&sameName(staff.nombre,name)&&staff.rol==='operador'&&staff.activo===true;
}

export async function inviteOperatorSafely(
 email:string,name:string,redirectTo:string,actions:StaffInvitationActions
):Promise<StaffInvitationResult>{
 const manualReview=(reason:string):StaffInvitationResult=>({
  ok:false,kind:'manual_review',reason
 });
 const started=(actions.now||Date.now)();
 let invitation:{user:InvitedAccount|null;error:unknown};
 try{
  invitation=await actions.invite(email,redirectTo);
 }catch{
  return manualReview('No se pudo confirmar la respuesta de Auth. Revisa si la invitación se creó antes de repetirla.');
 }
 if(invitation.error)return {ok:false,kind:'invite_failed',
  reason:'Auth no confirmó el envío. Comprueba si ya existe una cuenta con ese correo.'};
 const created=invitation.user;
 if(!created?.id||!isFreshInvitation(created,email,started,(actions.now||Date.now)()))
  return manualReview('Auth no confirmó una cuenta nueva e invitada. Revisa la identidad antes de conceder permisos.');

 // Comprobar ambos directorios antes de otorgar acceso. Nunca convertir
 // una cuenta de cliente en operador, aunque coincida su correo.
 let before:ProfileInspection|null;
 try{before=await actions.inspectProfiles(created.id);}
 catch{before=null;}
 if(!before)
  return manualReview('No se pudieron verificar los perfiles de Auth. No se concedieron permisos.');
 if(before.staff||before.customerLinked)
  return manualReview('La cuenta ya tiene un perfil de personal o cliente. No se modificaron sus permisos.');

 try{
  const result=await actions.insertProfile(created.id,email,name);
  if(!result.error)return {ok:true,userId:created.id};
 }catch{
  // Puede haberse insertado correctamente, aunque se perdiera la respuesta HTTP.
 }

 // En errores ambiguos volvemos a consultar. Jamás borramos una cuenta Auth,
 // porque podría haber sido confirmada o vinculada en paralelo.
 let after:ProfileInspection|null;
 try{after=await actions.inspectProfiles(created.id);}
 catch{after=null;}
 if(verifiedProfile(after,created.id,email,name))
  return {ok:true,userId:created.id,recovered:true};
 return manualReview('La invitación podría haberse enviado, pero no se pudo confirmar el perfil. Revisa Auth y Personal autorizado antes de reintentar.');
}
