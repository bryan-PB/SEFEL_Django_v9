// Endpoint público: solicitud de código para verificar buzón de una cotización de visitante.
// Deshabilitado por defecto: requiere ENABLE_QUOTE_EMAIL_OTP=true y la RPC de staging instalada.
import {getCors,isAllowedOrigin,clientIp,json,validQuoteEmail} from '../_shared/core.ts';
import {parseHostnames,isValidTurnstileResult} from '../_shared/turnstile.ts';
import {makeEmailCode,normalizedEmail,checkEmailOtpSecret,hashEmail,hashIp,hashCode,OTP_VALIDITY_SECONDS} from '../_shared/email-otp.ts';
import {asBase64Url,createMimeMessage} from '../mail-worker/template.ts';

async function gmailSend(to:string,code:string,fetcher:typeof fetch){
 const env=(name:string)=>Deno.env.get(name)||'';
 const required=['GMAIL_CLIENT_ID','GMAIL_CLIENT_SECRET','GMAIL_REFRESH_TOKEN','GMAIL_FROM'];
 if(required.some(name=>!env(name)))throw Error('Gmail no está configurado');
 const access=await fetcher('https://oauth2.googleapis.com/token',{
  method:'POST',signal:AbortSignal.timeout(8000),
  headers:{'content-type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({
   client_id:env('GMAIL_CLIENT_ID'),client_secret:env('GMAIL_CLIENT_SECRET'),
   refresh_token:env('GMAIL_REFRESH_TOKEN'),grant_type:'refresh_token'
  })
 });
 if(!access.ok)throw Error('No se pudo iniciar sesión en Gmail');
 const token=await access.json();
 if(typeof token.access_token!=='string')throw Error('Token Gmail ausente');
 const subject='SEFEL: confirma tu correo para solicitar una cotización';
 const text='Tu código de verificación SEFEL es '+code+
  '.\n\nCaduca en 10 minutos. No lo compartas.\nSi no solicitaste una cotización, ignora este mensaje.';
 const html='<html lang="es"><body style="font-family:Arial,sans-serif;color:#202830">'+
  '<h2>SEFEL · Verificación de correo</h2><p>Introduce este código para continuar con tu solicitud:</p>'+
  '<p style="font-size:30px;font-weight:700;letter-spacing:5px">'+code+'</p>'+
  '<p>Caduca en 10 minutos. No lo compartas.</p>'+
  '<p>Si no solicitaste una cotización, ignora este mensaje.</p></body></html>';
 const raw=asBase64Url(createMimeMessage({from:env('GMAIL_FROM'),to,subject,text,html}));
 const sent=await fetcher('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{
  method:'POST',signal:AbortSignal.timeout(8000),
  headers:{authorization:'Bearer '+token.access_token,'content-type':'application/json'},
  body:JSON.stringify({raw})
 });
 if(!sent.ok)throw Error('El servicio Gmail no aceptó el mensaje');
}

export function createEmailChallengeHandler(deps:{createAdmin:()=>any;fetcher:typeof fetch}){
 return async(req:Request)=>{
 const {createAdmin,fetcher}=deps;
 const cors=getCors(req);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'Método no permitido'},405,cors);
 if(!isAllowedOrigin(req))return json({error:'Origen no autorizado'},403,cors);
 if(Deno.env.get('ENABLE_QUOTE_EMAIL_OTP')!=='true'||Deno.env.get('ENABLE_QUOTE_RECEIPTS')!=='true')
  return json({error:'La verificación de correo aún no está habilitada.'},503,cors);
 const secret=Deno.env.get('EMAIL_OTP_HASH_SECRET');
 if(!checkEmailOtpSecret(secret))return json({error:'La verificación aún no está configurada.'},503,cors);

 let body:{correo?:unknown;turnstile_token?:unknown};
 try{
  const raw=await req.text();
  if(raw.length>4096)return json({error:'Solicitud demasiado grande.'},413,cors);
  body=JSON.parse(raw);
  if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Body inválido');
 }catch{return json({error:'Solicitud mal formada.'},400,cors);}
 const correo=normalizedEmail(body.correo);
 if(!correo||!validQuoteEmail(correo))return json({error:'Revisa el correo: formato incorrecto o datos de relleno.',fields:{correo:'Ingresa tu correo real.'}},422,cors);
 if(Deno.env.get('REQUIRE_TURNSTILE')!=='true')
  return json({error:'Verificación anti-bots no habilitada.'},503,cors);
 const captchaSecret=Deno.env.get('TURNSTILE_SECRET');
 const hostnames=[...new Set([...parseHostnames(Deno.env.get('TURNSTILE_ALLOWED_HOSTNAMES')||''),'bryan-pb.github.io'])];
 const captcha=body.turnstile_token;
 if(!captchaSecret||typeof captcha!=='string'||!captcha||captcha.length>2048)
  return json({error:'Completa la verificación anti-bots.'},422,cors);
 try{
  const check=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
   method:'POST',signal:AbortSignal.timeout(8000),
   body:new URLSearchParams({secret:captchaSecret,response:captcha,remoteip:clientIp(req)})
  });
  if(!check.ok||!isValidTurnstileResult(await check.json(),hostnames))
   return json({error:'La verificación anti-bots no es válida. Intenta nuevamente.'},403,cors);
 }catch{return json({error:'No pudimos comprobar la verificación anti-bots.'},503,cors);}

 const challengeId=crypto.randomUUID(),code=makeEmailCode();
 let admin;
 try{
  admin=createAdmin();
  const [emailHash,ipHash,codeHash]=await Promise.all([
   hashEmail(secret,correo),hashIp(secret,clientIp(req)),hashCode(secret,challengeId,code)
  ]);
  const {data:reserved,error:reserveError}=await admin.rpc('sefel_quote_email_start',{
   p_id:challengeId,p_email_hash:emailHash,p_ip_hash:ipHash,p_code_hash:codeHash
  });
  if(reserveError)throw reserveError;
  if(reserved!==true)
   return json({error:'Ya solicitaste varios códigos. Intenta nuevamente más tarde.'},429,cors);
  try{
   await gmailSend(correo,code,fetcher);
  }catch{
   try{await admin.rpc('sefel_quote_email_cancel',{p_id:challengeId});}catch{console.error('No se pudo cancelar un desafío');}
   return json({error:'No pudimos enviar el código a tu correo. Intenta nuevamente.'},503,cors);
  }
  return json({ok:true,challenge_id:challengeId,expires_in:OTP_VALIDITY_SECONDS},200,cors);
 }catch(error){
  console.error('quote-email-challenge',error instanceof Error?error.name:'Error');
  return json({error:'No se pudo iniciar la verificación de correo.'},503,cors);
 }
 };
}
