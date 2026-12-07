import {COMUNAS} from '../_shared/comunas.ts';
import {validChallengeId,validEmailCode,checkEmailOtpSecret,hashEmail,hashCode} from '../_shared/email-otp.ts';
import {createClient} from 'npm:@supabase/supabase-js@2';
import {parseHostnames,isValidTurnstileResult} from '../_shared/turnstile.ts';
import {json,getCors,isAllowedOrigin,getAdminClient,validateRequest,rutNormalized,sniffMime,plausibleFileStructure,plausibleDocx,DOCX_MIME,MAX_FILE,MAX_TOTAL,keyedHash,safeName} from '../_shared/core.ts';

Deno.serve(async(req)=>{
 const cors=getCors(req);
 if(req.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST') return json({error:'Método no permitido'},405,cors);
 if(!isAllowedOrigin(req)) return json({error:'Origen no autorizado'},403,cors);
 const storagePaths=[];
 let admin=null;
 try {
  if((Deno.env.get('ACCESS_HASH_SECRET')||'').length<32) return json({error:'Servidor sin configurar'},503,cors);
  admin=getAdminClient(createClient);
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
  // Comprobante privado opcional: el UUID por sí solo NUNCA revela un folio.
  // El navegador entrega además 256 bits aleatorios que se vinculan al correo.
  const receiptsEnabled=Deno.env.get('ENABLE_QUOTE_RECEIPTS')==='true';
  const suppliedId=String(form.get('submission_id')||'');
  if(suppliedId&&!validChallengeId(suppliedId))
   return json({error:'Identificador de cotización inválido.'},422,cors);
  if(receiptsEnabled && !suppliedId)
   return json({error:'Falta identificador de cotización.'},422,cors);
  const id=suppliedId||crypto.randomUUID();
  const suppliedProof=String(form.get('submission_proof')||'');
  if(receiptsEnabled&&!/^[a-f0-9]{64}$/.test(suppliedProof))
   return json({error:'Falta comprobante de envío válido.'},422,cors);
  // Vincula el comprobante al contenido enviado y al manifiesto de adjuntos.
  // Cambiar datos después de perder la respuesta no permite mostrar un folio
  // antiguo como si correspondiera a los nuevos datos del formulario.
  const requestManifest=JSON.stringify({
   data,files:form.getAll('archivos').map(file=>file instanceof File
    ? {name:file.name,size:file.size,type:file.type} : {invalid:true})
  });
  const proofHash=receiptsEnabled
   ? await keyedHash(Deno.env.get('ACCESS_HASH_SECRET')!,
      'sefel-quote-receipt:'+id+':'+suppliedProof+':'+requestManifest)
   : null;
  if(receiptsEnabled){
   const {data:existing,error:lookupError}=await admin.rpc('sefel_quote_receipt_lookup',{
    p_id:id,p_proof_hash:proofHash
   });
   if(lookupError) return json({error:'Servicio de recuperación no disponible.'},503,cors);
   if(existing?.folio&&existing?.id===id)
    return json({ok:true,id,folio:existing.folio,
      correo_pendiente:data.acepta_correo,recuperado:true},200,cors);
  }
  const {data:availableServices,error:svcError}=await admin.from('servicio').select('id').eq('activo',true);
  if(svcError)return json({error:'No se pudo validar el catálogo de servicios.'},503,cors);
  const errs=validateRequest(data,{serviceIds:(availableServices||[]).map(x=>x.id),validCommunes:COMUNAS});
  if(!['normal','urgente','flexible'].includes(data.prioridad))errs.prioridad='Selecciona una prioridad válida.';
  if(Object.keys(errs).length) return json({error:'Revisa los campos',fields:errs},422,cors);
  // El formato Word requiere tres capas preparadas: función Edge, SQL y Storage.
  // Desactivado por defecto para que un despliegue gradual no rompa cotizaciones.
  const quoteDocxEnabled=Deno.env.get('ENABLE_QUOTE_DOCX')==='true';
  const supportedFormats=quoteDocxEnabled?'JPG, PNG, PDF o Word (.docx)':'JPG, PNG o PDF';
  const files=form.getAll('archivos');
  if(files.length>3) return json({error:'Se permiten máximo 3 adjuntos por solicitud.'},422,cors);
  let total=0;
  const pending=[];
  for(const file of files){
   if(!(file instanceof File)) return json({error:'Adjunto no válido.'},422,cors);
   total+=file.size;
   if(file.size===0||file.size>MAX_FILE) return json({error:`${safeName(file.name)}: máximo 10 MB por archivo.`},422,cors);
   if(total>MAX_TOTAL) return json({error:'Máximo 18 MB sumando todos los archivos.'},422,cors);
   const mime=sniffMime(new Uint8Array(await file.slice(0,16).arrayBuffer()));
   if(!mime||(mime===DOCX_MIME&&!quoteDocxEnabled))
    return json({error:`${safeName(file.name)}: solo ${supportedFormats}.`},422,cors);
   const extOK=(mime==='image/jpeg'&&/\.jpe?g$/i.test(file.name))||(mime==='image/png'&&/\.png$/i.test(file.name))||(mime==='application/pdf'&&/\.pdf$/i.test(file.name))||(mime===DOCX_MIME&&/\.docx$/i.test(file.name));
   const tail=new Uint8Array(await file.slice(Math.max(0,file.size-1024)).arrayBuffer());
   if(!extOK||!plausibleFileStructure(mime,new Uint8Array(await file.slice(0,32).arrayBuffer()),tail,file.size)||(mime===DOCX_MIME&&!plausibleDocx(new Uint8Array(await file.arrayBuffer())))) return json({error:`${safeName(file.name)}: archivo inválido o incompleto.`},422,cors);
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
   const check=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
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
  const ipHash=await keyedHash(Deno.env.get('ACCESS_HASH_SECRET')!,`solicitud:${req.headers.get('cf-connecting-ip')||req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown'}`);
  const emailOtpEnabled=Deno.env.get('ENABLE_QUOTE_EMAIL_OTP')==='true';
  // Verificación OTP y escritura deben usar el recibo transaccional privado.
  if(emailOtpEnabled&&!receiptsEnabled)
   return json({error:'Verificación de correo sin recuperación transaccional configurada.'},503,cors);
  let otpContext:null|{challengeId:string;emailHash:string;codeHash:string}=null;
  // En modo tradicional mantenemos la cuota actual. Con OTP, la RPC de
  // verificación la contabiliza únicamente al introducir el código correcto.
  if(!emailOtpEnabled){
   const {data:allowed,error:limitError}=await admin.rpc('check_and_record_submission',{p_ip_hash:ipHash});
   if(limitError) throw limitError;
   if(!allowed) return json({error:'Límite de solicitudes alcanzado. Intenta dentro de una hora.'},429,cors);
  }
  // OTP se activa solo cuando se haya probado y habilitado el flujo completo.
  // Visitantes no crean usuarios en Auth. El código solo sirve para este correo.
  if(emailOtpEnabled){
   const secret=Deno.env.get('EMAIL_OTP_HASH_SECRET');
   if(!checkEmailOtpSecret(secret))
    return json({error:'Verificación de correo no configurada.'},503,cors);
   const challengeId=String(form.get('email_challenge_id')||'');
   const code=String(form.get('email_otp_code')||'');
   if(!validChallengeId(challengeId)||!validEmailCode(code))
    return json({error:'Introduce el código de seis dígitos recibido por correo.',
      fields:{email_otp_code:'Introduce el código enviado a tu correo.'}},422,cors);
   const [emailHash,codeHash]=await Promise.all([
    hashEmail(secret,data.correo),hashCode(secret,challengeId,code)
   ]);
   // Nunca subir adjuntos con un OTP inválido. El precheck registra intentos
   // erróneos, vincula el desafío a este UUID y limita reintentos correctos.
   // La confirmación final sigue siendo atómica con el INSERT en PostgreSQL.
   const {data:precheckStatus,error:precheckError}=await admin.rpc('sefel_quote_email_precheck',{
    p_id:challengeId,p_email_hash:emailHash,p_code_hash:codeHash,p_quote_id:id
   });
   if(precheckError) return json({error:'No pudimos comprobar el código. Intenta nuevamente.'},503,cors);
   if(precheckStatus!=='valid')
    return json({error:'Código incorrecto, vencido o agotado.',
     fields:{email_otp_code:'Revisa el código o solicita uno nuevo.'}},422,cors);
   // Consumo definitivo y creación se ejecutan en la MISMA transacción SQL.
   otpContext={challengeId,emailHash,codeHash};
  }

  // La PK de solicitud evita crear dos folios para el mismo UUID.
  const attached=[];
  for(const {file,mime} of pending){
   const ext=mime==='image/jpeg'?'jpg':mime==='image/png'?'png':mime===DOCX_MIME?'docx':'pdf';
   const path=`solicitudes/${id}/${crypto.randomUUID()}.${ext}`;
   const {error}=await admin.storage.from('adjuntos').upload(path,file,{contentType:mime,upsert:false});
   if(error) throw new Error('No fue posible guardar uno de los archivos adjuntos.');
   storagePaths.push(path);
   attached.push({nombre_original:safeName(file.name),ruta_storage:path,tipo_mime:mime,tamano_bytes:file.size});
  }
  const requestPayload={
   nombre:data.nombre,correo:data.correo,telefono:data.telefono,
   empresa_rut:data.corporativo?rutNormalized(data.rut_empresa):null,
   razon_social:data.corporativo?data.razon_social.trim():null,
   acepta_correo:data.acepta_correo,servicio:data.servicio,
   comuna:data.comuna,descripcion:data.descripcion,urgente:data.urgente,
   orden_compra:data.corporativo?data.orden_compra:null,
   centro_costo:data.corporativo?data.centro_costo:null,
   archivos:attached,admin_email:Deno.env.get('ADMIN_EMAIL')||null,
   prioridad:data.prioridad
  };
  const {data:record,error:saveError}=otpContext
   ? await admin.rpc('sefel_quote_request_verified_once',{
      p_id:id,p_proof_hash:proofHash,p_payload:requestPayload,
      p_challenge_id:otpContext.challengeId,p_email_hash:otpContext.emailHash,
      p_code_hash:otpContext.codeHash,p_rate_hash:ipHash
     })
   : receiptsEnabled
   ? await admin.rpc('sefel_quote_request_once',{
      p_id:id,p_proof_hash:proofHash,p_payload:requestPayload
     })
   : await admin.rpc('create_request_v5',{
      p_id:id,p_nombre:requestPayload.nombre,p_correo:requestPayload.correo,
      p_telefono:requestPayload.telefono,p_empresa_rut:requestPayload.empresa_rut,
      p_razon_social:requestPayload.razon_social,p_acepta_correo:requestPayload.acepta_correo,
      p_servicio:requestPayload.servicio,p_comuna:requestPayload.comuna,
      p_descripcion:requestPayload.descripcion,p_urgente:requestPayload.urgente,
      p_orden_compra:requestPayload.orden_compra,p_centro_costo:requestPayload.centro_costo,
      p_archivos:requestPayload.archivos,p_admin_email:requestPayload.admin_email,
      p_prioridad:requestPayload.prioridad
     });
  if(saveError) throw saveError;
  if(record?.verification_status==='rate_limited'){
   if(storagePaths.length){
    const {error:cleanup}=await admin.storage.from('adjuntos').remove(storagePaths);
    if(cleanup)console.error('No se pudieron limpiar adjuntos de verificación rechazada');
    storagePaths.length=0;
   }
   return json({error:'Límite de solicitudes alcanzado. Intenta dentro de una hora.'},429,cors);
  }
  if(record?.verification_status==='invalid'){
   if(storagePaths.length){
    const {error:cleanup}=await admin.storage.from('adjuntos').remove(storagePaths);
    if(cleanup)console.error('No se pudieron limpiar adjuntos de código inválido');
    storagePaths.length=0;
   }
   return json({error:'Código incorrecto, vencido o ya utilizado.',
    fields:{email_otp_code:'Comprueba el código. Puedes solicitar uno nuevo.'}},422,cors);
  }
  if(!record?.folio||record?.id!==id) throw Error('Respuesta de cotización inválida');
  // Si otra petición ganó la carrera, eliminar adjuntos de esta petición,
  // conservar la solicitud ya registrada y no programar otro correo.
  if(record?.replayed===true){
   if(storagePaths.length){
    const {error:cleanupError}=await admin.storage.from('adjuntos').remove(storagePaths);
    if(cleanupError)console.error('No se pudieron limpiar adjuntos duplicados');
    storagePaths.length=0;
   }
   return json({ok:true,folio:record.folio,id:record.id,
    correo_pendiente:data.acepta_correo,recuperado:true},200,cors);
  }
  // Se responde SOLO tras guardar en PostgreSQL; el correo nunca bloquea una solicitud.
  // Se registra como pendiente y mail-worker lo procesa/reintenta.
  const workerUrl=`${Deno.env.get('SUPABASE_URL')}/functions/v1/mail-worker`;
  const internalSecret=Deno.env.get('MAIL_DISPATCH_SECRET');
  if(internalSecret){
   const task=fetch(workerUrl,{method:'POST',headers:{'x-internal-secret':internalSecret,'content-type':'application/json'},body:'{}'}).catch(()=>{});
   // waitUntil habilita envío diferido compatible con Supabase Edge Functions.
   const runtime=(globalThis as unknown as {EdgeRuntime?:{waitUntil:(p:Promise<unknown>)=>void}}).EdgeRuntime;
   if(runtime?.waitUntil) runtime.waitUntil(task);
  }
  return json({ok:true,folio:record.folio,id:record.id,correo_pendiente:data.acepta_correo},201,cors);
 } catch(error) {
  if(admin&&storagePaths.length) await admin.storage.from('adjuntos').remove(storagePaths);
  // No filtrar detalles de Postgres ni secretos al visitante.
  console.error('submit-request error',error instanceof Error?error.message:'fallo');
  return json({error:'No se pudo registrar la solicitud. Intenta nuevamente.'},500,cors);
 }
});
