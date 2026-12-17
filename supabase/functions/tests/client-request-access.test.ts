import {createClientRequestAccessHandler} from '../client-request-access/handler.ts';
import {renderClientRequestAccessCode} from '../mail-worker/template.ts';

function equal(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Resultado inesperado: '+JSON.stringify(a)+' != '+JSON.stringify(b));}
function fixture(opts:{account?:boolean;confirmed?:boolean;request?:any;reserved?:string;linked?:boolean;nameMismatch?:boolean}={}){
 const env:Record<string,string>={
  ENABLE_QUOTE_EMAIL_OTP:'true',
  ENABLE_QUOTE_RECEIPTS:'true',
  EMAIL_OTP_HASH_SECRET:'test-only-otp-secret-with-thirty-two-characters',
  GMAIL_CLIENT_ID:'fake-client',GMAIL_CLIENT_SECRET:'fake-secret',
  GMAIL_REFRESH_TOKEN:'fake-refresh',GMAIL_FROM:'sefel@example.cl',
  ALLOWED_ORIGINS:'https://bryan-pb.github.io'
 };
 for(const [key,value] of Object.entries(env))Deno.env.set(key,value);
 const stats={admin:0,reserve:0,cancel:0,mail:0,token:0,confirm:0};
 let reservation:any=null,confirmation:any=null;
 const request=opts.request===undefined?{
  id:'11111111-1111-4111-8111-111111111111',folio:15,
  contacto_correo:'contacto@empresa.cl',cliente:{correo:'alternativo@empresa.cl'}
 }:opts.request;
 const admin={
  from:(table:string)=>{
   if(table!=='solicitud')throw Error('Tabla inesperada '+table);
   return {select:()=>({eq:()=>({maybeSingle:async()=>({data:request,error:null})})})};
  },
  rpc:async(name:string,args:any)=>{
   if(name==='sefel_cliente_solicitud_claim_start'){stats.reserve++;reservation=args;return {data:opts.reserved||'started',error:null};}
   if(name==='sefel_cliente_solicitud_claim_cancel'){stats.cancel++;return {data:null,error:null};}
   throw Error('RPC administrativa inesperada '+name);
  }
 };
 const userClient={
  auth:{getUser:async()=>({data:{user:{id:'22222222-2222-4222-8222-222222222222',email:'cuenta@empresa.cl',email_confirmed_at:opts.confirmed===false?null:'2026-12-16T12:00:00Z'}},error:null})},
  from:(table:string)=>{
   if(table!=='cuenta_cliente')throw Error('Tabla de cuenta inesperada '+table);
   return {select:()=>({eq:()=>({maybeSingle:async()=>({data:opts.account===false?null:{user_id:'22222222-2222-4222-8222-222222222222'},error:null})})})};
  },
  rpc:async(name:string,args:any)=>{
   if(name==='sefel_cliente_solicitud_nombre_difiere')return {data:opts.nameMismatch===true,error:null};
   if(name!=='sefel_cliente_vincular_solicitud')throw Error('RPC usuario inesperada '+name);
   stats.confirm++;confirmation=args;return {data:opts.linked===false?false:true,error:null};
  }
 };
 const fetcher=(async(url:URL|Request|string,init?:RequestInit)=>{
  const u=String(url);
  if(u==='https://oauth2.googleapis.com/token'){stats.token++;return Response.json({access_token:'fake-token'});}
  if(u==='https://gmail.googleapis.com/gmail/v1/users/me/messages/send'){stats.mail++;if(!JSON.parse(String(init?.body)).raw)throw Error('MIME vacío');return Response.json({id:'sent'});}
  throw Error('Red externa no esperada: '+u);
 }) as typeof fetch;
 const handler=createClientRequestAccessHandler({
  createAdmin:()=>{stats.admin++;return admin;},
  createUser:()=>userClient,
  fetcher,
  env:name=>env[name]
 });
 return {handler,stats,reservation:()=>reservation,confirmation:()=>confirmation};
}
const request=(body:any,authorization='Bearer token-de-prueba')=>new Request('https://api.sefel.test/functions/v1/client-request-access',{
 method:'POST',headers:{origin:'https://bryan-pb.github.io',authorization,'content-type':'application/json'},
 body:JSON.stringify(body)
});

Deno.test('Vinculación OTP: autentica cuenta cliente y envía el código al correo de contacto',async()=>{
 const x=fixture();const response=await x.handler(request({action:'start',folio:15}));
 equal(response.status,200);
 const body=await response.json();
 equal(body.ok,true);equal(body.expires_in,600);equal(typeof body.challenge_id,'string');
 equal(x.stats.mail,1);equal(x.stats.token,1);equal(x.stats.reserve,1);
 const args=x.reservation();
 equal(args.p_solicitud_id,'11111111-1111-4111-8111-111111111111');
 equal(/^[a-f0-9]{64}$/.test(args.p_email_hash),true);
 equal(/^[a-f0-9]{64}$/.test(args.p_ip_hash),true);
 equal(/^[a-f0-9]{64}$/.test(args.p_code_hash),true);
});

Deno.test('Vinculación OTP: no revela si el folio existe',async()=>{
 const x=fixture({request:null});
 const response=await x.handler(request({action:'start',folio:999999}));
 const body=await response.json();
 equal(response.status,200);equal(body.ok,true);equal(body.message.includes('Si el folio corresponde'),true);
 equal(x.stats.mail,0);equal(x.stats.reserve,0);
});

Deno.test('Vinculación OTP: exige sesión y cuenta cliente activa',async()=>{
 const noAccount=fixture({account:false});
 equal((await noAccount.handler(request({action:'start',folio:15}))).status,403);
 equal(noAccount.stats.admin,0);
 const unconfirmed=fixture({confirmed:false});
 equal((await unconfirmed.handler(request({action:'start',folio:15}))).status,401);
 equal(unconfirmed.stats.admin,0);
});

Deno.test('Vinculación OTP: código erróneo o vencido no crea vínculo',async()=>{
 const x=fixture({linked:false});
 const response=await x.handler(request({action:'confirm',challenge_id:'11111111-1111-4111-8111-111111111111',code:'123456'}));
 equal(response.status,400);equal(x.stats.confirm,1);
 equal(/^[a-f0-9]{64}$/.test(x.confirmation().p_code_hash),true);
});


Deno.test('Vinculación OTP: comprueba si el nombre de la solicitud difiere antes de vincular',async()=>{
 const x=fixture({nameMismatch:true});
 const response=await x.handler(request({action:'check_name',challenge_id:'11111111-1111-4111-8111-111111111111',code:'123456'}));
 equal(response.status,200);equal((await response.json()).name_mismatch,true);
 equal(x.stats.confirm,0);
});

Deno.test('Vinculación OTP: confirmación exitosa consume la RPC autenticada',async()=>{
 const x=fixture();
 const response=await x.handler(request({action:'confirm',challenge_id:'11111111-1111-4111-8111-111111111111',code:'123456'}));
 equal(response.status,200);equal((await response.json()).ok,true);equal(x.stats.confirm,1);
});

Deno.test('Correo de vinculación: solo admite seis dígitos y explica la caducidad',()=>{
 const mail=renderClientRequestAccessCode('123456',15);
 equal(mail.subject.includes('vincular SEF-000015'),true);
 equal(mail.text.includes('123456'),true);
 equal(mail.text.includes('10 minutos'),true);
 let rejected=false;try{renderClientRequestAccessCode('12x456',15);}catch{rejected=true;}
 equal(rejected,true);
});
