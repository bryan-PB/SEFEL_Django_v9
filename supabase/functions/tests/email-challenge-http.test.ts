import {createEmailChallengeHandler} from '../quote-email-challenge/handler.ts';
function equal(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Resultado inesperado: '+JSON.stringify(a)+' != '+JSON.stringify(b));}
function fixture(opts:{enabled?:boolean;captcha?:boolean;limit?:boolean;gmailFail?:boolean}={}){
 const env={ENABLE_QUOTE_EMAIL_OTP:opts.enabled===false?'false':'true',ENABLE_QUOTE_RECEIPTS:'true',EMAIL_OTP_HASH_SECRET:'test-only-otp-secret-with-thirty-two-characters',REQUIRE_TURNSTILE:'true',TURNSTILE_SECRET:'fake',TURNSTILE_ALLOWED_HOSTNAMES:'bryan-pb.github.io',ALLOWED_ORIGINS:'https://bryan-pb.github.io',GMAIL_CLIENT_ID:'fake-client',GMAIL_CLIENT_SECRET:'fake-secret',GMAIL_REFRESH_TOKEN:'fake-refresh',GMAIL_FROM:'sefel@example.test'};
 for(const [k,v] of Object.entries(env))Deno.env.set(k,v);
 const stats={reserve:0,cancel:0,mail:0,token:0};
 let reserved:any;
 const admin={rpc:async(name:string,args:any)=>{if(name==='sefel_quote_email_start'){stats.reserve++;reserved=args;return {data:!opts.limit,error:null};}if(name==='sefel_quote_email_cancel'){stats.cancel++;return {data:null,error:null};}throw Error('RPC inesperada');}};
 const fetcher=(async(url:URL|Request|string,init?:RequestInit)=>{
  const u=String(url);
  if(u.includes('challenges.cloudflare.com'))return Response.json({success:opts.captcha!==false,hostname:'bryan-pb.github.io',action:'sefel_cotizacion'});
  if(u==='https://oauth2.googleapis.com/token'){stats.token++;return Response.json({access_token:'fake-token'});}
  if(u==='https://gmail.googleapis.com/gmail/v1/users/me/messages/send'){stats.mail++;if(!JSON.parse(String(init?.body)).raw)throw Error('Sin MIME');return Response.json({}, {status:opts.gmailFail?503:200});}
  throw Error('Red externa prohibida');
 }) as typeof fetch;
 const handler=createEmailChallengeHandler({createAdmin:()=>admin,fetcher});
 return {stats,handler,reserved:()=>reserved};
}
const request=(correo='visitante@example.test')=>new Request('https://api.sefel.test/functions/v1/quote-email-challenge',{method:'POST',headers:{origin:'https://bryan-pb.github.io','content-type':'application/json'},body:JSON.stringify({correo,turnstile_token:'fake-captcha'})});
Deno.test('Gmail OTP simulado: código enviado, respuesta sin código y reserva con hashes',async()=>{
 const x=fixture();const r=await x.handler(request());equal(r.status,200);const body=await r.json();
 equal(body.expires_in,600);equal(Object.keys(body).sort(),['challenge_id','expires_in','ok']);equal(x.stats.mail,1);
 const a=x.reserved();equal(a.p_id,body.challenge_id);equal(Object.keys(a).sort(),['p_code_hash','p_email_hash','p_id','p_ip_hash']);
 for(const k of ['p_code_hash','p_email_hash','p_ip_hash'])equal(/^[a-f0-9]{64}$/.test(a[k]),true);
});
Deno.test('Gmail OTP simulado: captcha, formato, límite y bandera impiden envío',async()=>{
 for(const [opts,correo,status] of [[{enabled:false},'visitante@example.test',503],[{captcha:false},'visitante@example.test',403],[{},'invalido',422],[{limit:true},'visitante@example.test',429]] as const){
  const x=fixture(opts);equal((await x.handler(request(correo))).status,status);equal(x.stats.mail,0);
 }
});
Deno.test('Gmail OTP simulado: fallo de envío cancela desafío sin declarar éxito',async()=>{
 const x=fixture({gmailFail:true});const r=await x.handler(request());equal(r.status,503);equal(x.stats.cancel,1);equal('challenge_id' in await r.json(),false);
});
