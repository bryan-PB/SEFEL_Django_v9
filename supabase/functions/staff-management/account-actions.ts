// Controlador aislado: todas las operaciones externas requieren preparación SQL y resultado.
import {json} from '../_shared/core.ts';
export async function manageAccount(sup:any,actor:string,body:any,cors:Record<string,string>){
 const id=typeof body.id==='string'?body.id:'';
 const kind=body.action==='set_active'?'operador':body.kind;
 const action=body.action==='set_active'?(body.activo===true?'enable':'disable'):body.operation;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||id.toLowerCase()===actor.toLowerCase()||
    !['operador','cliente'].includes(kind)||!['enable','disable','delete'].includes(action)||
    (body.action==='set_active'&&typeof body.activo!=='boolean'))
  return json({error:'Operación de cuenta inválida.'},422,cors);
 const confirmation=typeof body.confirmation==='string'?body.confirmation:null;
 if(action==='delete'&&(!confirmation||confirmation.length>254))
  return json({error:'Escribe el correo exacto de la cuenta para eliminarla.'},422,cors);
 const operation=crypto.randomUUID();
 const {error:prepareError}=await sup.rpc('sefel_begin_account_action',{p_actor:actor,p_target:id,p_kind:kind,p_action:action,p_confirmation:confirmation,p_operation:operation});
 if(prepareError){
  const code=prepareError.code;
  return json({error:code==='22023'?'El correo de confirmación no coincide.':code==='42501'?'Operación no autorizada.':code==='55000'?'La cuenta tiene una operación pendiente o archivos propios. Requiere revisión administrativa.':'No se pudo preparar la operación.'},code==='42501'?403:code==='22023'?422:code==='55000'?409:503,cors);
 }
 // Un fallo de comunicación puede haber ejecutado la acción remota. No liberar
 // la operación ni permitir reactivación hasta revisar el resultado real.
 try{
  const result=action==='delete'
    ?await sup.auth.admin.deleteUser(id,false)
    :await sup.auth.admin.updateUserById(id,{ban_duration:action==='enable'?'none':'876000h'});
  if(result.error)return json({error:'No se pudo confirmar el cambio en Auth. La cuenta quedó bloqueada para revisión administrativa.',requiere_revision:true},503,cors);
  const {error:finishError}=await sup.rpc('sefel_finish_account_action',{p_target:id,p_operation:operation,p_success:true});
  if(finishError)return json({error:'Auth respondió, pero falta confirmar el resultado. No repitas la operación sin revisar su estado.',requiere_revision:true},503,cors);
  return json({ok:true,mensaje:action==='delete'?'Cuenta eliminada. Se conservó el historial.':action==='enable'?'Cuenta activada. Debe iniciar una sesión nueva.':'Cuenta desactivada.'},200,cors);
 }catch{
  return json({error:'No se pudo confirmar el resultado. La cuenta quedó bloqueada para revisión administrativa.',requiere_revision:true},503,cors);
 }
}
