import {createClient} from 'npm:@supabase/supabase-js@2';
const json=(v:any,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
const base64=(x:string)=>{const bytes=new TextEncoder().encode(x);let bin='';for(const b of bytes)bin+=String.fromCharCode(b);return btoa(bin);};
const b64url=(x:string)=>base64(x).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function token(){const req=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:Deno.env.get('GMAIL_CLIENT_ID')!,client_secret:Deno.env.get('GMAIL_CLIENT_SECRET')!,refresh_token:Deno.env.get('GMAIL_REFRESH_TOKEN')!,grant_type:'refresh_token'})});if(!req.ok)throw Error('OAuth token unavailable');const result=await req.json();if(!result.access_token)throw Error('OAuth token missing');return result.access_token;}
async function send(token:string,to:string,subject:string,body:string){const from=Deno.env.get('GMAIL_FROM')!;const valid=(v:string)=>/^[^\s@\r\n]+@[^\s@\r\n]+\.[^\s@\r\n]+$/.test(v);if(!valid(from)||!valid(to))throw Error('Email address invalid');const encodedSubject='=?UTF-8?B?'+base64(subject)+'?=';const lines=['From: '+from,'To: '+to,'Subject: '+encodedSubject,'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',base64(body).match(/.{1,76}/g)?.join('\r\n')||''];const raw=b64url(lines.join('\r\n'));const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({raw})});if(!r.ok){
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
 const {data:request,error:re}=await sup.from('solicitud').select('folio,comuna,servicio:servicio_id(nombre),cliente:cliente_id(nombre)').eq('id',item.solicitud_id).single();if(re)throw re;
 const folio='SEF-'+String(request.folio).padStart(6,'0');
 const name=request.cliente?.nombre||'cliente',service=request.servicio?.nombre||'Servicio';
 const subj=item.tipo==='urgente'?'[URGENTE] Nueva solicitud '+folio:'SEFEL: solicitud '+folio+' recibida';
 const body=item.tipo==='urgente'?'Nueva solicitud URGENTE en SEFEL.\nFolio: '+folio+'\nServicio: '+service+'\nComuna: '+request.comuna+'\nRevisa la intranet para consultar antecedentes.':'Hola '+name+',\n\nRecibimos tu solicitud de cotización en SEFEL.\nFolio: '+folio+'\nServicio: '+service+'\nComuna: '+request.comuna+'\n\nNuestro equipo evaluará los antecedentes y te contactará por correo. Esta recepción no equivale a una cotización aprobada.';
 const messageId=await send(bearer,item.destinatario,subj,body);
 const {error:ue}=await sup.from('notificacion').update({estado:'enviada',enviada_en:new Date().toISOString(),actualizado_en:new Date().toISOString(),respuesta:'Gmail id '+messageId}).eq('id',item.id);if(ue)throw ue;sent++;
 }catch(err){
 failed++;const attempt=item.intentos||1;
 await sup.from('notificacion').update({estado:attempt>=5?'fallida':'pendiente',proximo_intento:new Date(Date.now()+Math.min(2**attempt*60000,3600000)).toISOString(),respuesta:err instanceof Error?err.message.slice(0,150):'Error de correo',actualizado_en:new Date().toISOString()}).eq('id',item.id);
 }
 }
 return json({ok:true,procesadas:items.length,enviadas:sent,reintentos:failed});
 }catch(err){console.error('mail-worker',err);return json({error:'No se pudo procesar cola, queda para reintento'},500);}
});