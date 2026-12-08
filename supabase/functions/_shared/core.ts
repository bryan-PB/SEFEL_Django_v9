// Utilidades puras: reutilizadas por Edge Functions y pruebas Node.
export const MAX_FILE = 10 * 1024 * 1024;
export const MAX_TOTAL = 18 * 1024 * 1024;
export const SERVICE_IDS = ['estructuras','fabricacion','obra_civil','mantencion','otro'];
export const FILE_MIMES = ['image/jpeg','image/png','application/pdf'];

// Reglas conservadoras para detectar relleno evidente, no verificar identidades.
const fillerWords=new Set(['caca','popo','asdf','qwer','zxcv','sdfgh','hjkl']);
function contentTokens(value:unknown){return String(value??'').normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];}
function noisyWord(word:string){
 if(!/^[a-z]{8,}$/.test(word))return false;
 const distinct=new Set(word).size,pairs=Array.from({length:word.length-1},(_,i)=>word.slice(i,i+2));
 return distinct<=5&&distinct/word.length<=0.5&&new Set(pairs).size/pairs.length<=0.7;
}
function obviousNoise(value:unknown){
 const tokens=contentTokens(value).filter(w=>/\p{L}/u.test(w)),long=tokens.filter(w=>w.length>=8);
 return long.length>=2&&long.length>=tokens.length/2&&long.filter(noisyWord).length>=Math.ceil(long.length*0.75);
}
function fakeName(value:unknown){const t=contentTokens(value);return t.length>=2&&t.every(w=>fillerWords.has(w)||noisyWord(w));}
function fakeCompany(value:unknown){const t=contentTokens(value).filter(w=>!['spa','ltda','limitada','sa','eirl','s','a'].includes(w));return t.length>0&&t.every(w=>fillerWords.has(w)||noisyWord(w));}
function fakeQuoteEmail(value:unknown){const [local,domain]=String(value??'').trim().toLowerCase().split('@');return !!domain&&fillerWords.has(local.split('+')[0])&&fillerWords.has(domain.split('.')[0]);}

function words(value:string){return String(value).match(/[\p{L}\p{N}]+/gu)?.filter(w=>/[\p{L}]/u.test(w))||[];}
function isFiller(value:string){
 const s=String(value||'').toLowerCase();const w=words(s);
 return /asdf|qwer|zxcv|sdfgh|hjkl|lorem ipsum|texto de prueba sin sentido/i.test(s)
  || w.some(x=>/(.)\1{4,}/u.test(x))
  || w.some((x,i)=>i>=2&&x===w[i-1]&&x===w[i-2])
  || w.length>=3&&new Set(w).size===1
  || w.length>=4&&new Set(w).size<=2;
}
export function validName(value:string){
 const s=String(value||'').trim().replace(/\s+/g,' ');
 return s.length>=5&&s.length<=120&&s.split(' ').length>=2&&/^[\p{L}\p{M}]+(?:[ .’'\-][\p{L}\p{M}]+)*$/u.test(s)&&!isFiller(s)&&!fakeName(s);
}
export function validEmail(value:unknown) {
 if(typeof value!=='string')return false;
 const s=value.trim().toLowerCase();
 if(s.length<6||s.length>200||s.includes('..')||!/^[a-z0-9][a-z0-9._%+\-]{0,63}@[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?)+$/.test(s))return false;
 const domain=s.split('@')[1];
 return !/^(?:gmail|gmai1|gmial|gmal)\.(?:cl|con|co|com\.cl)$|^(?:gmai1|gmial|gmal)\.com$/.test(domain);
}
export function validQuoteEmail(value:unknown){return validEmail(value)&&!fakeQuoteEmail(value);}
export function validCompany(value:unknown){
 if(typeof value!=='string')return false;
 const s=value.trim();
 return s.length>=3&&s.length<=200&&/[\p{L}]{3,}/u.test(s)&&/^[\p{L}\p{M}\p{N} .,'’&()\-\/]+$/u.test(s)&&!fakeCompany(s)&&!isFiller(s);
}
export function validDescription(value:unknown,min=30,max=4000,minWords=4){
 const s=String(value||'').trim().replace(/\s+/g,' '),w=words(s);
 return s.length>=min&&s.length<=max&&w.length>=minWords&&[...s].filter(c=>/\p{L}/u.test(c)).length>=8
  &&!/[<>\\{}]/.test(s)&&!isFiller(s)&&!obviousNoise(s);
}
export function normalizePhone(raw:unknown):string|null {
    const compact=String(raw??'').trim().replace(/[\s()\-]/g,'');
    if(!/^\+?\d+$/.test(compact))return null;
    const national=compact.startsWith('+56')?compact.slice(3):compact.startsWith('56')&&compact.length===11?compact.slice(2):compact;
    if(!/^[2-9]\d{8}$/.test(national)||/(\d)\1{7,}/.test(national)||national==='987654321')return null;
    return '+56'+national;
}
export function validPhone(value:unknown){return normalizePhone(value)!==null;}
export function rutNormalized(value:unknown) {
 const cleaned = String(value ?? '').replace(/[.\s]/g,'').toUpperCase();
 if (!/^\d{7,8}-[0-9K]$/.test(cleaned)) return null;
 const [number,check] = cleaned.split('-');
 if(/^(\d)\1+$/.test(number))return null;
 let sum=0, factor=2;
 for (let i=number.length-1;i>=0;i--) {
  sum += Number(number[i])*factor;
  factor = factor===7 ? 2 : factor+1;
 }
 const remainder=11-(sum%11);
 const dv=remainder===11?'0':remainder===10?'K':String(remainder);
 return dv===check ? cleaned : null;
}
type RequestFields={nombre:string;correo:string;telefono:string;servicio:string;comuna:string;descripcion:string;acepta_datos:boolean;corporativo?:boolean;rut_empresa?:string;razon_social?:string;orden_compra?:string;centro_costo?:string};
export function validateRequest(data:RequestFields,{serviceIds=SERVICE_IDS,validCommunes=null}:{serviceIds?:string[];validCommunes?:string[]|null}={}) {
 const e:Record<string,string>={};
 if (!validName(data.nombre)) e.nombre='Escribe nombre y apellido válidos.';
 if (!validQuoteEmail(data.correo)) e.correo='Ingresa un correo válido.';
 if (!validPhone(data.telefono)) e.telefono='Ingresa un teléfono chileno de 9 dígitos nacionales (fijo o móvil), sin secuencias repetitivas. Puedes pegar el número con +56.';
 if (!serviceIds.includes(data.servicio)) e.servicio='Selecciona un servicio válido.';
 if (typeof data.comuna!=='string'||!/[\p{L}]/u.test(data.comuna)||data.comuna.trim().length<2||data.comuna.trim().length>80||(validCommunes&&!validCommunes.includes(data.comuna.trim()))) e.comuna='Selecciona una comuna válida de Chile.';
 if (!validDescription(data.descripcion)) e.descripcion='Describe con claridad el trabajo, sin texto de relleno (mínimo 30 caracteres y 4 palabras).';
 if (data.acepta_datos !== true) e.acepta_datos='Debes aceptar el uso de tus datos para gestionar el contacto.';
 if (data.corporativo===true) {
  if (!rutNormalized(data.rut_empresa)) e.rut_empresa='Revisa el RUT: dígito verificador o patrón repetitivo no admitido.';
  if (!validCompany(data.razon_social)) e.razon_social='Ingresa una razón social válida, sin texto de relleno.';
 }
 if (data.orden_compra && String(data.orden_compra).length>100) e.orden_compra='Máximo 100 caracteres.';
 if (data.centro_costo && String(data.centro_costo).length>100) e.centro_costo='Máximo 100 caracteres.';
 return e;
}
export function sniffMime(bytes:Uint8Array) {
 if (bytes.length>=3 && bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff) return 'image/jpeg';
 if (bytes.length>=8 && [137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x)) return 'image/png';
 if (bytes.length>=5 && [37,80,68,70,45].every((x,i)=>bytes[i]===x)) return 'application/pdf';
 return null;
}
export function safeName(name:unknown) { return String(name).replace(/[\\/\r\n\0<>]/g,'_').slice(0,160); }
export function randomCode(length=20) {
 // 32 caracteres = 5 bits/byte. Evita sesgo de módulo y confusiones 0/O.
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 const out=new Uint8Array(length);
 crypto.getRandomValues(out);
 return [...out].map(x=>alphabet[x&31]).join('');
}
export async function keyedHash(secret:string,value:string) {
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)));
 return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export function json(data:unknown,status=200,headers:Record<string,string>={}) {
 return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers}});
}
const PAGES_ORIGIN='https://bryan-pb.github.io';
export function getCors(req:Request) {
 const origin=req.headers.get('origin')||'';
 const allowed=[...(Deno.env.get('ALLOWED_ORIGINS')||'').split(',').map(s=>s.trim()).filter(Boolean), PAGES_ORIGIN];
 return {
  'access-control-allow-origin':allowed.includes(origin)?origin:(allowed.includes('*')?'*':'null'),
  'access-control-allow-methods':'POST, OPTIONS',
  'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,x-internal-secret',
  'vary':'Origin'
 };
}
export function isAllowedOrigin(req:Request) {
 const o=req.headers.get('origin');
 const allow=[...(Deno.env.get('ALLOWED_ORIGINS')||'').split(',').map(s=>s.trim()), PAGES_ORIGIN];
 return !o||allow.includes(o)||allow.includes('*');
}
export function getAdminClient<T>(createClient:(url:string,key:string,options:{auth:{persistSession:boolean;autoRefreshToken:boolean}})=>T):T {
 const url=Deno.env.get('SUPABASE_URL');
 const key=Deno.env.get('SUPABASE_SECRET_KEY')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!key) throw new Error('Falta configuración privada de Supabase');
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
export function clientIp(req:Request) {
 // En despliegue Supabase, los headers de proxy se proporcionan por infraestructura.
 return (req.headers.get('cf-connecting-ip')||req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown').trim();
}

// Verificación estructural básica de archivos. La verificación de contenido y malware no
// puede garantizarse solamente con firmas: usar defensa adicional en producción.
export function plausibleFileStructure(mime:string,head:Uint8Array,tail:Uint8Array,size:number){
 if(size<16||sniffMime(head)!==mime)return false;
 if(mime==='image/jpeg')return size>=32&&tail.length>=2&&tail[tail.length-2]===255&&tail[tail.length-1]===217;
 if(mime==='image/png'){
  const ihdr=new TextDecoder().decode(head.slice(12,16));
  const iend=new TextDecoder().decode(tail.slice(-8,-4));
  return size>=57&&ihdr==='IHDR'&&iend==='IEND';
 }
 if(mime==='application/pdf')return new TextDecoder('latin1').decode(tail).includes('%%EOF');
 return false;
}
