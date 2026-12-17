// Vinculación de una solicitud existente a una cuenta cliente mediante OTP al correo
// de contacto guardado en la solicitud. Nunca se vincula por coincidencia de correo.
import {getCors,isAllowedOrigin,clientIp,json,validQuoteEmail} from '../_shared/core.ts';
import {makeEmailCode,normalizedEmail,checkEmailOtpSecret,hashEmail,hashIp,hashCode,validChallengeId,validEmailCode,OTP_VALIDITY_SECONDS} from '../_shared/email-otp.ts';
import {asBase64Url,createMimeMessage,renderClientRequestAccessCode} from '../mail-worker/template.ts';

const GENERIC_MESSAGE='Si el folio corresponde a una solicitud disponible, enviaremos un código al correo de contacto registrado. Introduce ese código para vincularla.';

async function gmailSend(to:string,code:string,folio:number,fetcher:typeof fetch,env:(name:string)=>string){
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
 const {subject,text,html}=renderClientRequestAccessCode(code,folio);
 const raw=asBase64Url(createMimeMessage({from:env('GMAIL_FROM'),to,subject,text,html}));
 const sent=await fetcher('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{
  method:'POST',signal:AbortSignal.timeout(8000),
  headers:{authorization:'Bearer '+token.access_token,'content-type':'application/json'},
  body:JSON.stringify({raw})
 });
 if(!sent.ok)throw Error('El servicio Gmail no aceptó el mensaje');
}

export function createClientRequestAccessHandler(deps:{
 createAdmin:()=>any;
 createUser:(authorization:string)=>any;
 fetcher:typeof fetch;
 env?:(name:string)=>string|undefined;
}){
 return async(req:Request)=>{
  const {createAdmin,createUser,fetcher}=deps;
  const env=(name:string)=>deps.env?.(name)??Deno.env.get(name)??'';
  const cors=getCors(req);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return json({error:'Método no permitido'},405,cors);
  if(!isAllowedOrigin(req))return json({error:'Origen no autorizado'},403,cors);

  const authorization=req.headers.get('Authorization')||'';
  const token=authorization.replace(/^Bearer\s+/i,'');
  if(!/^Bearer\s+\S+$/i.test(authorization))return json({error:'Inicia sesión para continuar.'},401,cors);

  let userClient:any,user:any;
  try{
   userClient=createUser(authorization);
   const result=await userClient.auth.getUser(token);
   user=result?.data?.user;
   if(result?.error||!user||!user.email_confirmed_at)
    return json({error:'La sesión no está activa o el correo aún no está confirmado.'},401,cors);
   const {data:account,error:accountError}=await userClient
    .from('cuenta_cliente').select('user_id').eq('user_id',user.id).maybeSingle();
   if(accountError||!account)
    return json({error:'Esta función está disponible solo para cuentas de cliente activas.'},403,cors);
  }catch{
   return json({error:'No se pudo verificar la cuenta de cliente.'},401,cors);
  }

  let body:any;
  try{
   const raw=await req.text();
   if(raw.length>4096)return json({error:'Solicitud demasiado grande.'},413,cors);
   body=JSON.parse(raw);
   if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Body inválido');
  }catch{return json({error:'Solicitud mal formada.'},400,cors);}

  const secret=env('EMAIL_OTP_HASH_SECRET');
  if(env('ENABLE_QUOTE_EMAIL_OTP')!=='true'||env('ENABLE_QUOTE_RECEIPTS')!=='true'||!checkEmailOtpSecret(secret))
   return json({error:'La verificación por correo aún no está habilitada.'},503,cors);

  if(body.action==='start'){
   const folio=Number(body.folio);
   if(!Number.isSafeInteger(folio)||folio<1||folio>999999999)
    return json({error:'Ingresa un folio válido.'},422,cors);
   try{
    const admin=createAdmin();
    const {data:request,error:requestError}=await admin.from('solicitud')
     .select('id,folio,contacto_correo,cliente:cliente_id(correo)')
     .eq('folio',folio).maybeSingle();
    if(requestError)throw requestError;

    const challengeId=crypto.randomUUID();
    if(request){
     const email=normalizedEmail(request.contacto_correo)||normalizedEmail(request.cliente?.correo);
     if(email&&validQuoteEmail(email)){
      const code=makeEmailCode();
      const [emailHash,ipHash,codeHash]=await Promise.all([
       hashEmail(secret,email),hashIp(secret,clientIp(req)),hashCode(secret,challengeId,code)
      ]);
      const {data:reserved,error:reserveError}=await admin.rpc('sefel_cliente_solicitud_claim_start',{
       p_challenge_id:challengeId,p_user_id:user.id,p_solicitud_id:request.id,
       p_email_hash:emailHash,p_ip_hash:ipHash,p_code_hash:codeHash
      });
      if(reserveError)throw reserveError;
      if(reserved==='already_linked')
       return json({ok:true,already_linked:true,message:'Esta solicitud ya está vinculada a tu cuenta.'},200,cors);
      if(reserved==='rate_limited')
       return json({error:'Ya solicitaste varios códigos. Espera 15 minutos antes de intentarlo nuevamente.'},429,cors);
      if(reserved==='started'){
       try{
        await gmailSend(email,code,folio,fetcher,env);
       }catch{
        try{await admin.rpc('sefel_cliente_solicitud_claim_cancel',{p_challenge_id:challengeId,p_user_id:user.id});}
        catch{console.error('No se pudo cancelar el desafío de vinculación');}
        return json({error:'No pudimos enviar el código al correo de contacto. Intenta nuevamente más tarde.'},503,cors);
       }
      }
     }
    }
    // La misma respuesta evita revelar si un folio existe o si ya pertenece a otra cuenta.
    return json({ok:true,challenge_id:challengeId,expires_in:OTP_VALIDITY_SECONDS,message:GENERIC_MESSAGE},200,cors);
   }catch(error){
    console.error('client-request-access start',error instanceof Error?error.name:'Error');
    return json({error:'No se pudo iniciar la vinculación. Intenta nuevamente.'},503,cors);
   }
  }

  if(body.action==='check_name'){
   if(!validChallengeId(body.challenge_id)||!validEmailCode(body.code))
    return json({error:'Ingresa el código de seis dígitos recibido por correo.'},422,cors);
   try{
    const codeHash=await hashCode(secret,body.challenge_id,body.code);
    const {data:mismatch,error}=await userClient.rpc('sefel_cliente_solicitud_nombre_difiere',{
     p_challenge_id:body.challenge_id,p_code_hash:codeHash
    });
    if(error)throw error;
    return json({ok:true,name_mismatch:mismatch===true},200,cors);
   }catch(error){
    console.error('client-request-access name check',error instanceof Error?error.name:'Error');
    return json({error:'No pudimos comprobar los datos. Revisa el código e inténtalo nuevamente.'},400,cors);
   }
  }

  if(body.action==='confirm'){
   if(!validChallengeId(body.challenge_id)||!validEmailCode(body.code))
    return json({error:'Ingresa el código de seis dígitos recibido por correo.'},422,cors);
   try{
    const codeHash=await hashCode(secret,body.challenge_id,body.code);
    const {data:linked,error}=await userClient.rpc('sefel_cliente_vincular_solicitud',{
     p_challenge_id:body.challenge_id,p_code_hash:codeHash
    });
    if(error)throw error;
    if(linked!==true)
     return json({error:'El código es incorrecto, venció o la solicitud ya está vinculada a otra cuenta.'},400,cors);
    return json({ok:true,message:'Solicitud vinculada correctamente.'},200,cors);
   }catch(error){
    console.error('client-request-access confirm',error instanceof Error?error.name:'Error');
    return json({error:'No pudimos verificar el código. Comprueba que siga vigente e inténtalo otra vez.'},400,cors);
   }
  }

  return json({error:'Acción no válida.'},400,cors);
 };
}
