import {checkEmailOtpSecret,hashEmail,hashCode,validChallengeId,validEmailCode} from '../_shared/email-otp.ts';
import {DOCX_MIME,validDocxArchive} from '../_shared/docx.ts';
import {fileManifestWithDigests} from '../_shared/file-manifest.ts';
import {COMUNAS} from '../_shared/comunas.ts';
import {parseHostnames,isValidTurnstileResult} from '../_shared/turnstile.ts';
import {json,getCors,isAllowedOrigin,validateRequest,rutNormalized,normalizePhone,sniffMime,plausibleFileStructure,MAX_FILE,MAX_TOTAL,keyedHash,safeName} from '../_shared/core.ts';

// Las dependencias administrativas se inyectan desde el entrypoint, nunca desde HTTP.
export function createSubmitHandler(deps:{createAdmin:()=>any;fetcher:typeof fetch}){
 return async(req:Request)=>{
 const {createAdmin,fetcher}=deps;
 const cors=getCors(req);
 if(req.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST') return json({error:'Método no permitido'},405,cors);
 if(!isAllowedOrigin(req)) return json({error:'Origen no autorizado'},403,cors);
 const storagePaths:string[]=[];
 let admin:ReturnType<typeof createAdmin>|null=null;
 let saveStarted=false;
 const cleanup=async()=>{
  if(!admin||!storagePaths.length)return;
  try{
   const {error}=await admin.storage.from('adjuntos').remove(storagePaths);
   if(error)console.error('No se pudieron limpiar adjuntos de un intento fallido');
  }catch{
   console.error('No se pudieron limpiar adjuntos de un intento fallido');
  }
 };
 try {
  if((Deno.env.get('ACCESS_HASH_SECRET')||'').length<32) return json({error:'Servidor sin configurar'},503,cors);
  admin=createAdmin();
  const form=await req.formData();
  const data={
   nombre:String(form.get('nombre')||''),correo:String(form.get('correo')||'').toLowerCase().trim(),
   telefono:String(form.get('telefono')||''),servicio:String(form.get('servicio')||''),
   comuna:String(form.get('comuna')||''),descripcion:String(form.get('descripcion')||''),
   corporativo:form.get('corporativo')==='true',rut_empresa:String(form.get('rut_empresa')||''),
   razon_social:String(form.get('razon_social')||''),orden_compra:String(form.get('orden_compra')||''),
   centro_costo:String(form.get('centro_costo')||''),urgente:form.get('urgente')==='true',
   prioridad:String(form.get('prioridad')||'normal'),
   acepta_correo:form.get('acepta_correo')==='true',acepta_datos:form.get('acepta_datos')==='true'
  };
  const {data:availableServices,error:svcError}=await admin.from('servicio').select('id').eq('activo',true);
  if(svcError)return json({error:'No se pudo validar el catálogo de servicios.'},503,cors);
  const errs=validateRequest(data,{serviceIds:(availableServices||[]).map((x:{id:string})=>x.id),validCommunes:COMUNAS});
  if(!['normal','urgente','flexible'].includes(data.prioridad))errs.prioridad='Selecciona una prioridad válida.';
  if(Object.keys(errs).length) return json({error:'Revisa los campos',fields:errs},422,cors);
  const files=form.getAll('archivos');
  if(files.length>3) return json({error:'Se permiten máximo 3 adjuntos por solicitud.'},422,cors);
  let total=0;
  const pending=[];
  for(const file of files){
   if(!(file instanceof File)) return json({error:'Adjunto no válido.'},422,cors);
   total+=file.size;
   if(file.size===0||file.size>MAX_FILE) return json({error:`${safeName(file.name)}: máximo 10 MB por archivo.`},422,cors);
   if(total>MAX_TOTAL) return json({error:'Máximo 18 MB sumando todos los archivos.'},422,cors);
   const isDocx=/\.docx$/i.test(file.name);
   const allowDocx=Deno.env.get('ENABLE_QUOTE_DOCX')==='true';
   if(isDocx&&(!allowDocx||!await validDocxArchive(new Uint8Array(await file.arrayBuffer()))))
    return json({error:'El documento Word no está habilitado o tiene una estructura no admitida.'},422,cors);
   const mime=isDocx?DOCX_MIME:sniffMime(new Uint8Array(await file.slice(0,16).arrayBuffer()));
   if(!mime) return json({error:`${safeName(file.name)}: solo JPG, PNG o PDF reales.`},422,cors);
   const extOK=(mime==='image/jpeg'&&/\.jpe?g$/i.test(file.name))||(mime==='image/png'&&/\.png$/i.test(file.name))||(mime==='application/pdf'&&/\.pdf$/i.test(file.name))||(mime===DOCX_MIME&&isDocx);
   const tail=new Uint8Array(await file.slice(Math.max(0,file.size-1024)).arrayBuffer());
   if(!extOK||(mime!==DOCX_MIME&&!plausibleFileStructure(mime,new Uint8Array(await file.slice(0,32).arrayBuffer()),tail,file.size))) return json({error:`${safeName(file.name)}: archivo inválido o incompleto.`},422,cors);
   pending.push({file,mime});
  }
  // Ninguna cotización se registra si Turnstile no está configurado y verificado.
  if(Deno.env.get('REQUIRE_TURNSTILE')!=='true')return json({error:'La recepción pública todavía no está habilitada.'},503,cors);
  const secret=Deno.env.get('TURNSTILE_SECRET');
  const validHosts=[...new Set([...parseHostnames(Deno.env.get('TURNSTILE_ALLOWED_HOSTNAMES')||''),'bryan-pb.github.io'])];
  if(!secret||!validHosts.length)return json({error:'Verificación anti-bots sin configurar en el servidor.'},503,cors);
  const token=String(form.get('turnstile_token')||'');
  if(!token||token.length>2048)return json({error:'Completa la verificación anti-bots.'},422,cors);
  let verification;
  try {
   const check=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',signal:AbortSignal.timeout(8000),
    body:new URLSearchParams({secret,response:token,remoteip:req.headers.get('cf-connecting-ip')||''})
   });
   if(!check.ok)return json({error:'No fue posible comprobar la verificación. Intenta nuevamente.'},503,cors);
   verification=await check.json();
  } catch {
   return json({error:'El servicio de verificación no respondió. Intenta más tarde.'},503,cors);
  }
  if(!isValidTurnstileResult(verification,validHosts))
   return json({error:'La verificación anti-bots no es válida para este sitio. Vuelve a intentarlo.'},403,cors);
  // Los clientes antiguos sin identificador mantienen el flujo previo.
  const receiptsEnabled=Deno.env.get('ENABLE_QUOTE_RECEIPTS')==='true';
  const emailOtpEnabled=Deno.env.get('ENABLE_QUOTE_EMAIL_OTP')==='true';
  const otpSecret=Deno.env.get('EMAIL_OTP_HASH_SECRET');
  if(emailOtpEnabled&&(!receiptsEnabled||!checkEmailOtpSecret(otpSecret)))
   return json({error:'Verificación de correo no disponible. Conserva tus datos.'},503,cors);
  const suppliedId=String(form.get('submission_id')||'');
  const suppliedProof=String(form.get('submission_proof')||'');
  const useReceipt=receiptsEnabled&&Boolean(suppliedId||suppliedProof);
  if(emailOtpEnabled&&!useReceipt)return json({error:'Actualiza SEFEL para verificar tu correo antes de cotizar.'},422,cors);
  if(useReceipt&&(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(suppliedId)||!/^[a-f0-9]{64}$/.test(suppliedProof)))
   return json({error:'Comprobante de cotización inválido.'},422,cors);
  const id=useReceipt?suppliedId.toLowerCase():crypto.randomUUID();
  const proofHash=useReceipt?await keyedHash(Deno.env.get('ACCESS_HASH_SECRET')!,
   'sefel-quote-receipt:'+id+':'+suppliedProof+':'+JSON.stringify({data,files:await fileManifestWithDigests(files as File[])})):null;
  if(useReceipt){
   const {data:existing,error:lookupError}=await admin.rpc('sefel_quote_receipt_lookup',{p_id:id,p_proof_hash:proofHash});
   if(lookupError)return json({error:'Servicio de recuperación no disponible. Conserva tus datos.'},503,cors);
   if(existing?.id===id&&existing?.folio)
    return json({ok:true,id,folio:existing.folio,correo_pendiente:data.acepta_correo,recuperado:true},200,cors);
  }
  const ipHash=await keyedHash(Deno.env.get('ACCESS_HASH_SECRET')!,`solicitud:${req.headers.get('cf-connecting-ip')||req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown'}`);
  let otpContext:{challengeId:string;emailHash:string;codeHash:string}|null=null;
  const invalidOtp=()=>json({error:'Código incorrecto, vencido o agotado. Revisa el código o solicita uno nuevo.',fields:{email_otp_code:'Verifica tu código de seis dígitos.'}},422,cors);
  if(emailOtpEnabled){
   const challengeId=form.get('email_challenge_id'),code=form.get('email_otp_code');
   if(!validChallengeId(challengeId)||!validEmailCode(code)||!checkEmailOtpSecret(otpSecret))return invalidOtp();
   const [emailHash,codeHash]=await Promise.all([hashEmail(otpSecret,data.correo),hashCode(otpSecret,challengeId,code)]);
   const {data:status,error:precheckError}=await admin.rpc('sefel_quote_email_precheck',{p_id:challengeId,p_email_hash:emailHash,p_code_hash:codeHash,p_quote_id:id});
   if(precheckError) return json({error:'No fue posible comprobar el correo. Conserva tus datos.'},503,cors);
   if(status!=='valid'){
    // Otro intento simultáneo puede haber confirmado después del lookup inicial.
    const {data:existing,error:lookupError}=await admin.rpc('sefel_quote_receipt_lookup',{p_id:id,p_proof_hash:proofHash});
    if(lookupError)return json({error:'Servicio de recuperación no disponible.'},503,cors);
    if(existing?.id===id&&existing?.folio)return json({ok:true,id,folio:existing.folio,correo_pendiente:data.acepta_correo,recuperado:true},200,cors);
    return invalidOtp();
   }
   otpContext={challengeId,emailHash,codeHash};
  }else{
   const {data:allowed,error:limitError}=await admin.rpc('check_and_record_submission',{p_ip_hash:ipHash});
   if(limitError) throw limitError;
   if(!allowed) return json({error:'Límite de solicitudes alcanzado. Intenta dentro de una hora.'},429,cors);
  }
  const attached=[];
  for(const {file,mime} of pending){
   const ext=mime==='image/jpeg'?'jpg':mime==='image/png'?'png':mime===DOCX_MIME?'docx':'pdf';
   const path=`solicitudes/${id}/${crypto.randomUUID()}.${ext}`;
   // Registrar antes de subir: Storage puede guardar y perder su respuesta.
   storagePaths.push(path);
   const {error}=await admin.storage.from('adjuntos').upload(path,file,{contentType:mime,upsert:false});
   if(error) throw new Error('No fue posible guardar uno de los archivos adjuntos.');
   attached.push({nombre_original:safeName(file.name),ruta_storage:path,tipo_mime:mime,tamano_bytes:file.size});
  }
  const args={
   p_id:id,p_nombre:data.nombre,p_correo:data.correo,p_telefono:normalizePhone(data.telefono),
   p_empresa_rut:data.corporativo?rutNormalized(data.rut_empresa):null,
   p_razon_social:data.corporativo?data.razon_social.trim():null,p_acepta_correo:data.acepta_correo,
   p_servicio:data.servicio,p_comuna:data.comuna,p_descripcion:data.descripcion,p_urgente:data.urgente,
   p_orden_compra:data.corporativo?data.orden_compra:null,p_centro_costo:data.corporativo?data.centro_costo:null,
   p_archivos:attached,p_admin_email:Deno.env.get('ADMIN_EMAIL')||null,p_prioridad:data.prioridad
  };
  const payload=Object.fromEntries(Object.entries(args).filter(([key])=>key!=='p_id').map(([key,value])=>[key.slice(2),value]));
  // La respuesta puede perderse incluso después del commit de PostgreSQL.
  saveStarted=true;
  const {data:record,error:saveError}=otpContext
   ? await admin.rpc('sefel_quote_request_verified_once',{p_id:id,p_proof_hash:proofHash,p_payload:payload,p_challenge_id:otpContext.challengeId,p_email_hash:otpContext.emailHash,p_code_hash:otpContext.codeHash,p_rate_hash:ipHash})
   : useReceipt
   ? await admin.rpc('sefel_quote_request_once',{p_id:id,p_proof_hash:proofHash,p_payload:payload})
   : await admin.rpc('create_request_v5',args);
  if(saveError){
   if(useReceipt&&saveError.code==='42501'&&saveError.message==='Comprobante incorrecto'){
    await cleanup();
    return json({error:'El comprobante no coincide. Confirma con SEFEL el resultado antes de iniciar otra solicitud.'},409,cors);
   }
   throw saveError;
  }
  if(otpContext&&record?.verification_status==='invalid'){await cleanup();return invalidOtp();}
  if(otpContext&&record?.verification_status==='rate_limited'){await cleanup();return json({error:'Límite de solicitudes alcanzado. Intenta dentro de una hora.'},429,cors);}
  if(!record?.folio||record?.id!==id)throw Error('Respuesta de cotización inválida');
  if(useReceipt&&record.replayed===true){
   await cleanup();
   return json({ok:true,id,folio:record.folio,correo_pendiente:data.acepta_correo,recuperado:true},200,cors);
  }
  // Se responde SOLO tras guardar en PostgreSQL; el correo nunca bloquea una solicitud.
  // Se registra como pendiente y mail-worker lo procesa/reintenta.
  const workerUrl=`${Deno.env.get('SUPABASE_URL')}/functions/v1/mail-worker`;
  const internalSecret=Deno.env.get('MAIL_DISPATCH_SECRET');
  if(internalSecret){
   const task=fetcher(workerUrl,{method:'POST',headers:{'x-internal-secret':internalSecret,'content-type':'application/json'},body:'{}'}).catch(()=>{});
   // waitUntil habilita envío diferido compatible con Supabase Edge Functions.
   const runtime=(globalThis as unknown as {EdgeRuntime?:{waitUntil:(p:Promise<unknown>)=>void}}).EdgeRuntime;
   if(runtime?.waitUntil) runtime.waitUntil(task);
  }
  return json({ok:true,folio:record.folio,id:record.id,correo_pendiente:data.acepta_correo},201,cors);
 } catch(error) {
  if(admin&&storagePaths.length&&!saveStarted) await cleanup();
  if(saveStarted&&storagePaths.length) console.error('Resultado SQL incierto; conservar adjuntos para reconciliación segura.');
  // No filtrar detalles de Postgres ni secretos al visitante.
  console.error('submit-request error',error instanceof Error?error.message:'fallo');
  return json({error:'No se pudo registrar la solicitud. Intenta nuevamente.'},500,cors);
 }
 };
}
