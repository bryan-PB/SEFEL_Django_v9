import {makeZip,standardParts} from './docx-fixture.ts';
import {DOCX_MIME} from '../_shared/docx.ts';
import {createSubmitHandler} from '../submit-request/handler.ts';
function equal(actual:unknown,expected:unknown,label=''){
 if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error(label+' esperado '+JSON.stringify(expected)+'; obtenido '+JSON.stringify(actual));
}
const ID='99999999-9999-4999-8999-999999999999',PROOF='f'.repeat(64);
function form(opts:{proof?:string;legacy?:boolean;description?:string;files?:number;token?:string;origin?:string;changedFile?:boolean;otpCode?:string;attachment?:File}={}){
 const fd=new FormData();
 for(const [k,v] of Object.entries({nombre:'Carolina Soto',correo:'carolina@ejemplo.test',telefono:'912345678',servicio:'estructuras',comuna:'Concepción',descripcion:opts.description||'Necesito inspección y mantención de una estructura de acero existente.',prioridad:'normal',acepta_datos:'true',acepta_correo:'true',turnstile_token:opts.token??'captcha-prueba'}))fd.set(k,v);
 if(!opts.legacy){fd.set('submission_id',ID);fd.set('submission_proof',opts.proof??PROOF);}
 if(opts.otpCode!==undefined){fd.set('email_challenge_id','33333333-3333-4333-8333-333333333333');fd.set('email_otp_code',opts.otpCode);}
 if(opts.attachment)fd.append('archivos',opts.attachment);
 else for(let i=0;i<(opts.files??1);i++)fd.append('archivos',new File(['%PDF-1.4\n'+(opts.changedFile?'B':'A')+' contenido de prueba '+i+'\n%%EOF'],'plano'+i+'.pdf',{type:'application/pdf'}));
 return new Request('https://api.sefel.test/functions/v1/submit-request',{method:'POST',headers:{origin:opts.origin??'https://bryan-pb.github.io'},body:fd});
}
function fixture(opts:{flag?:boolean;captcha?:string;failUpload?:number;failCleanup?:boolean;loseSaveResponse?:boolean;rateLimited?:boolean;lookupError?:boolean;race?:boolean;otp?:boolean;otpInvalid?:boolean;otpStatus?:string;missingOtpSecret?:boolean;docx?:boolean}={}){
 // Solo entorno local de Deno; no se necesita ninguna clave real.
 const env={ACCESS_HASH_SECRET:'test-only-secret-with-more-than-thirty-two-characters',REQUIRE_TURNSTILE:'true',TURNSTILE_SECRET:'fake-turnstile',TURNSTILE_ALLOWED_HOSTNAMES:'bryan-pb.github.io',ALLOWED_ORIGINS:'https://bryan-pb.github.io',ENABLE_QUOTE_RECEIPTS:opts.flag===false?'false':'true',ENABLE_QUOTE_EMAIL_OTP:opts.otp?'true':'false',ENABLE_QUOTE_DOCX:opts.docx?'true':'false',EMAIL_OTP_HASH_SECRET:opts.missingOtpSecret?'':'test-only-otp-secret-with-thirty-two-characters',SUPABASE_URL:'https://api.sefel.test',MAIL_DISPATCH_SECRET:'fake-mail'};
 for(const [k,v] of Object.entries(env))Deno.env.set(k,v);
 const files=new Set<string>(),receipts=new Map<string,{hash:string;response:{id:string;folio:number};paths:string[]}>();
 const stats={uploads:0,removes:0,saves:0,notifications:0,mail:0,quota:0,lookups:0,prechecks:0,verifiedSaves:0,mime:''};
 let lost=false;let release!:()=>void;const gate=new Promise<void>(r=>release=r);
 const admin={
  from:(_name:string)=>({select:(_cols:string)=>({eq:async()=>({data:[{id:'estructuras'}],error:null})})}),
  storage:{from:(_bucket:string)=>({
   upload:async(path:string,_file:File,options:{contentType:string})=>{stats.mime=options.contentType;stats.uploads++;files.add(path);if(stats.uploads===opts.failUpload)throw Error('respuesta de carga perdida');return {error:null};},
   remove:async(paths:string[])=>{stats.removes++;if(opts.failCleanup)throw Error('storage inaccesible');for(const p of paths)files.delete(p);return {error:null};}
  })},
  rpc:async(name:string,args:any)=>{
   if(name==='sefel_quote_receipt_lookup'){
    stats.lookups++;
    if(opts.lookupError)return {data:null,error:{message:'sin servicio'}};
    const found=receipts.get(args.p_id);
    if(opts.race&&stats.lookups<=2){if(stats.lookups===2)release();await gate;}
    return {data:found?.hash===args.p_proof_hash?found?.response:null,error:null};
   }
   if(name==='check_and_record_submission'){stats.quota++;return {data:!opts.rateLimited,error:null};}
   if(name==='sefel_quote_email_precheck'){stats.prechecks++;return {data:opts.otpInvalid?'invalid':'valid',error:null};}
   if(name==='sefel_quote_request_verified_once'){
    stats.verifiedSaves++;
    if(opts.otpStatus)return {data:{verification_status:opts.otpStatus},error:null};
    stats.quota++;
   }
   if(name==='create_request_v5'||name==='sefel_quote_request_once'||name==='sefel_quote_request_verified_once'){
    const found=receipts.get(args.p_id);
    if(found){
     if(found.hash!==args.p_proof_hash)return {data:null,error:{code:'42501',message:'Comprobante incorrecto'}};
     return {data:{...found.response,replayed:true},error:null};
    }
    stats.saves++;stats.notifications++;
    const response={id:args.p_id,folio:stats.saves};
    const paths=(args.p_payload?.archivos??args.p_archivos).map((f:any)=>f.ruta_storage);
    receipts.set(args.p_id,{hash:args.p_proof_hash,response,paths});
    if(opts.loseSaveResponse&&!lost){lost=true;throw Error('respuesta SQL perdida después del commit');}
    return {data:{...response,replayed:false},error:null};
   }
   throw Error('RPC no simulada '+name);
  }
 };
 const fetcher=(async(url:URL|Request|string)=>{
  const u=String(url);
  if(u==='https://challenges.cloudflare.com/turnstile/v0/siteverify'){
   if(opts.captcha==='timeout')throw Error('timeout');
   return Response.json({success:opts.captcha!=='invalid',hostname:opts.captcha==='wrong-host'?'otro.test':'bryan-pb.github.io',action:'sefel_cotizacion'});
  }
  if(u==='https://api.sefel.test/functions/v1/mail-worker'){stats.mail++;return Response.json({ok:true});}
  throw Error('Red externa prohibida '+u);
 }) as typeof fetch;
 const handler=createSubmitHandler({createAdmin:()=>admin,fetcher});
 return {handler,files,receipts,stats};
}
Deno.test('HTTP: cotización nueva y reintento recuperan el mismo folio sin otra carga ni correo',async()=>{
 const x=fixture();const a=await x.handler(form());equal(a.status,201);const first=await a.json();
 const b=await x.handler(form());equal(b.status,200);const second=await b.json();equal(second.folio,first.folio);equal(second.recuperado,true);
 equal(x.stats.saves,1);equal(x.stats.notifications,1);equal(x.stats.mail,1);equal(x.stats.uploads,1);equal(x.stats.quota,1);equal(x.files.size,1);
});
Deno.test('HTTP: dos peticiones concurrentes devuelven un folio y limpian solo archivos del intento perdedor',async()=>{
 const x=fixture({race:true});const [a,b]=await Promise.all([x.handler(form()),x.handler(form())]);
 equal([a.status,b.status].sort(),[200,201]);equal((await a.json()).folio,(await b.json()).folio);
 equal(x.stats.saves,1);equal(x.stats.mail,1);equal(x.stats.uploads,2);equal(x.files.size,1);equal(x.files.has(x.receipts.get(ID)!.paths[0]),true);
});
Deno.test('HTTP: respuesta SQL perdida tras commit conserva adjuntos y permite recuperar el folio',async()=>{
 const x=fixture({loseSaveResponse:true});const a=await x.handler(form());equal(a.status,500);equal(x.stats.removes,0);equal(x.files.size,1);
 const b=await x.handler(form());equal(b.status,200);equal((await b.json()).folio,1);equal(x.stats.saves,1);equal(x.stats.notifications,1);equal(x.files.size,1);
});
Deno.test('HTTP: pérdida de respuesta al subir segundo archivo revierte cargas antes de escribir SQL',async()=>{
 const x=fixture({failUpload:2});const r=await x.handler(form({files:2}));equal(r.status,500);equal(x.stats.saves,0);equal(x.files.size,0);equal(x.stats.removes,1);
});
Deno.test('HTTP: error al limpiar Storage no oculta la respuesta HTTP principal',async()=>{
 const x=fixture({failUpload:2,failCleanup:true});const r=await x.handler(form({files:2}));equal(r.status,500);equal(x.stats.saves,0);equal(x.stats.removes,1);
});
Deno.test('HTTP: comprobante incorrecto o contenido modificado no revela el folio ni borra archivos originales',async()=>{
 const x=fixture();equal((await x.handler(form())).status,201);
 for(const options of [{proof:'e'.repeat(64)},{changedFile:true},{description:'Necesito construir otra estructura en un terreno diferente.'}]){
  const r=await x.handler(form(options));equal(r.status,409);const body=await r.json();equal('folio' in body,false);
 }
 equal(x.stats.saves,1);equal(x.files.size,1);equal(x.files.has(x.receipts.get(ID)!.paths[0]),true);
});
Deno.test('HTTP: captcha inválido, otro hostname, timeout o origen no autorizado impiden cualquier escritura',async()=>{
 for(const captcha of ['invalid','wrong-host','timeout']){
  const x=fixture({captcha});const r=await x.handler(form());equal(r.status,captcha==='timeout'?503:403);equal(x.stats.uploads,0);equal(x.stats.saves,0);equal(x.stats.quota,0);
 }
 const x=fixture();equal((await x.handler(form({origin:'https://otro.test'}))).status,403);equal(x.stats.saves,0);
});
Deno.test('HTTP: límites, comprobante malformado y fallo de lookup no suben archivos',async()=>{
 const x=fixture({rateLimited:true});equal((await x.handler(form())).status,429);equal(x.stats.uploads,0);
 const y=fixture({lookupError:true});equal((await y.handler(form())).status,503);equal(y.stats.uploads,0);
 const z=fixture();equal((await z.handler(form({proof:'incorrecto'}))).status,422);equal(z.stats.uploads,0);
});
Deno.test('HTTP: clientes antiguos y bandera apagada mantienen creación tradicional',async()=>{
 const x=fixture();equal((await x.handler(form({legacy:true}))).status,201);equal(x.stats.lookups,0);
 const y=fixture({flag:false});equal((await y.handler(form())).status,201);equal(y.stats.lookups,0);
});

Deno.test('OTP HTTP: falta código o código inválido no llega a Storage ni consume cuota',async()=>{
 const x=fixture({otp:true,otpInvalid:true});
 equal((await x.handler(form())).status,422);equal((await x.handler(form({otpCode:'123456'}))).status,422);
 equal(x.stats.prechecks,1);equal(x.stats.uploads,0);equal(x.stats.quota,0);equal(x.stats.saves,0);
});
Deno.test('OTP HTTP: código válido registra con RPC atómica y recupera folio sin otro código',async()=>{
 const x=fixture({otp:true});const a=await x.handler(form({otpCode:'123456'}));equal(a.status,201);
 const b=await x.handler(form());equal(b.status,200);equal((await b.json()).folio,(await a.json()).folio);
 equal(x.stats.verifiedSaves,1);equal(x.stats.prechecks,1);equal(x.stats.quota,1);equal(x.stats.uploads,1);
});
Deno.test('OTP HTTP: configuración incompleta o cliente antiguo no evita verificación',async()=>{
 const x=fixture({otp:true,flag:false});equal((await x.handler(form({otpCode:'123456'}))).status,503);equal(x.stats.saves,0);
 const y=fixture({otp:true,missingOtpSecret:true});equal((await y.handler(form({otpCode:'123456'}))).status,503);
 const z=fixture({otp:true});equal((await z.handler(form({legacy:true,otpCode:'123456'}))).status,422);equal(z.stats.uploads,0);
});
Deno.test('OTP HTTP: rechazo definitivo tras carga limpia archivos sin crear cotización',async()=>{
 for(const status of ['invalid','rate_limited']){
  const x=fixture({otp:true,otpStatus:status});equal((await x.handler(form({otpCode:'123456'}))).status,status==='invalid'?422:429);
  equal(x.stats.saves,0);equal(x.files.size,0);equal(x.stats.removes,1);
 }
});

Deno.test('DOCX HTTP: bandera apagada o archivo falso no llegan a Storage',async()=>{
 const valid=new File([await makeZip(standardParts,true)],'informe.docx',{type:DOCX_MIME});
 const x=fixture();equal((await x.handler(form({attachment:valid}))).status,422);equal(x.stats.uploads,0);
 const y=fixture({docx:true});const fake=new File(['%PDF-1.4 archivo falso %%EOF'],'informe.docx',{type:DOCX_MIME});
 equal((await y.handler(form({attachment:fake}))).status,422);equal(y.stats.uploads,0);
});
Deno.test('DOCX HTTP: Word comprimido conserva OTP y recupera folio sin otra carga',async()=>{
 const x=fixture({docx:true,otp:true});const file=new File([await makeZip(standardParts,true)],'informe.docx',{type:DOCX_MIME});
 equal((await x.handler(form({attachment:file,otpCode:'123456'}))).status,201);
 equal(x.stats.mime,DOCX_MIME);equal(x.stats.verifiedSaves,1);equal(x.stats.uploads,1);
 equal(x.receipts.get(ID)?.paths[0].endsWith('.docx'),true);
 equal((await x.handler(form({attachment:file}))).status,200);equal(x.stats.uploads,1);
});

Deno.test('Teléfono demasiado largo se rechaza antes de guardar o subir archivos',async()=>{
 const x=fixture();
 const request=form();
 const data=await request.formData();data.set('telefono','+56254215263212');
 const r=await x.handler(new Request(request.url,{method:'POST',headers:{origin:request.headers.get('origin')||'https://bryan-pb.github.io'},body:data}));
 equal(r.status,422);const body=await r.json();equal(Boolean(body.fields?.telefono),true);equal(x.stats.saves,0);equal(x.stats.uploads,0);
});
