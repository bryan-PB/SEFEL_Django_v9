import {createClient} from 'npm:@supabase/supabase-js@2';
import {asBase64Url,createMimeMessage,renderNotification} from './template.ts';
const json=(v:any,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
async function token(){const req=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:Deno.env.get('GMAIL_CLIENT_ID')!,client_secret:Deno.env.get('GMAIL_CLIENT_SECRET')!,refresh_token:Deno.env.get('GMAIL_REFRESH_TOKEN')!,grant_type:'refresh_token'})});if(!req.ok)throw Error('OAuth token unavailable');const result=await req.json();if(!result.access_token)throw Error('OAuth token missing');return result.access_token;}
async function send(token:string,to:string,subject:string,text:string,html:string){
 const from=Deno.env.get('GMAIL_FROM')!;
 const raw=asBase64Url(createMimeMessage({from,to,subject,text,html}));
 const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({raw})});
 if(!r.ok){
  // Solo se conserva el código del problema, nunca tokens ni respuesta completa.
  let reason='unknown';
  try{
   const payload=await r.json();
   const candidate=payload?.error?.errors?.[0]?.reason||payload?.error?.status;
   if(typeof candidate==='string'&&/^[A-Za-z0-9_.-]{1,64}$/.test(candidate))reason=candidate;
  }catch{}
  throw Error('Gmail HTTP '+r.status+' '+reason);
 }const result=await r.json();return String(result.id||'confirmed').slice(0,100);}
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return json({error:'Método no permitido'},405);
 // El frontend submit-request conserva la autorización por secreto interno.
 // El programador pg_cron usa un token aleatorio guardado en Supabase Vault.
 // Solo service_role puede invocar la RPC de verificación; jamás exponemos el token.
 const secret=Deno.env.get('MAIL_DISPATCH_SECRET');
 const internalAuthorized=Boolean(secret&&secret.length>=32&&req.headers.get('x-internal-secret')===secret);
 if(!internalAuthorized){
  const scheduleToken=req.headers.get('x-scheduler-token')||'';
  if(!/^[a-f0-9]{64}$/.test(scheduleToken))return json({error:'No autorizado'},401);
  const url=Deno.env.get('SUPABASE_URL');
  const key=Deno.env.get('SUPABASE_SECRET_KEY')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!key)return json({error:'No autorizado'},401);
  try{
   const service=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error}=await service.rpc('sefel_verify_mail_scheduler',{p_token:scheduleToken});
   if(error||data!==true)return json({error:'No autorizado'},401);
  }catch{return json({error:'No autorizado'},401);}
 }
 const required=['GMAIL_CLIENT_ID','GMAIL_CLIENT_SECRET','GMAIL_REFRESH_TOKEN','GMAIL_FROM'];
 if(required.some(x=>!Deno.env.get(x)))return json({error:'Gmail aún no está configurado: correos en cola'},503);
 try{
 const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SECRET_KEY')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!key)throw Error('Supabase credentials missing');
 const sup=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:items,error}=await sup.rpc('claim_notifications',{p_max:15});if(error)throw error;
 if(!items?.length)return json({ok:true,procesadas:0});
 let bearer:string;try{bearer=await token();}catch(err){
 for(const n of items){await sup.from('notificacion').update({estado:n.intentos>=5?'fallida':'pendiente',proximo_intento:new Date(Date.now()+120000).toISOString(),respuesta:'No fue posible renovar el token OAuth',actualizado_en:new Date().toISOString()}).eq('id',n.id);}
 throw err;
 }
 let sent=0,failed=0;
 for(const item of items){
 try{
 // La instantánea se activa SOLO después de instalar sus columnas en solicitud.
 // Mientras tanto la consulta mantiene compatibilidad con la base publicada.
 const fields=Deno.env.get('ENABLE_QUOTE_CONTACT_SNAPSHOTS')==='true'
  ? 'folio,comuna,prioridad,urgente,contacto_nombre,servicio:servicio_id(nombre),cliente:cliente_id(nombre)'
  : 'folio,comuna,prioridad,urgente,servicio:servicio_id(nombre),cliente:cliente_id(nombre)';
 const {data:rawRequest,error:re}=await sup.from('solicitud')
  .select(fields).eq('id',item.solicitud_id).single();
 if(re)throw re;
 if(!rawRequest)throw new Error('No se encontró la solicitud del correo.');
 // El selector condicional no tiene un literal único para inferencia en PostgREST.
 // Tipar los campos esperados sin asumir que la instantánea ya está migrada.
 const request=rawRequest as unknown as {
  folio:number;comuna:string;prioridad:string;urgente:boolean;
  contacto_nombre?:string|null;
  cliente:{nombre?:string}|null;
  servicio:{nombre?:string}|null;
 };
 const folio='SEF-'+String(request.folio).padStart(6,'0');
 // Las relaciones many-to-one regresan un objeto; tipar explícitamente la forma
 // tras la consulta para que Deno no infiera erróneamente arreglos.
 const contact=request.cliente as unknown as {nombre?:string}|null;
 const selectedService=request.servicio as unknown as {nombre?:string}|null;
 const name=request.contacto_nombre||contact?.nombre||'cliente';
 const service=selectedService?.nombre||'Servicio';
 const {subject,text,html}=renderNotification({tipo:item.tipo,folio,nombre:name,servicio:service,comuna:request.comuna,prioridad:request.prioridad,urgente:request.urgente});
 const messageId=await send(bearer,item.destinatario,subject,text,html);
 const {error:ue}=await sup.from('notificacion').update({estado:'enviada',enviada_en:new Date().toISOString(),actualizado_en:new Date().toISOString(),respuesta:'Gmail id '+messageId}).eq('id',item.id);if(ue)throw ue;sent++;
 }catch(err){
 failed++;const attempt=item.intentos||1;
 await sup.from('notificacion').update({estado:attempt>=5?'fallida':'pendiente',proximo_intento:new Date(Date.now()+Math.min(2**attempt*60000,3600000)).toISOString(),respuesta:err instanceof Error?err.message.slice(0,150):'Error de correo',actualizado_en:new Date().toISOString()}).eq('id',item.id);
 }
 }
 return json({ok:true,procesadas:items.length,enviadas:sent,reintentos:failed});
 }catch(err){console.error('mail-worker',err);return json({error:'No se pudo procesar cola, queda para reintento'},500);}
});