import { createClient } from 'npm:@supabase/supabase-js@2';
const json=(obj:any,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(obj),{status,headers:{'content-type':'application/json','cache-control':'no-store',...headers}});
const cors=(req:Request)=>{const o=req.headers.get('origin')||'';const allowed=[...(Deno.env.get('ALLOWED_ORIGINS')||'').split(',').map(x=>x.trim()),'https://bryan-pb.github.io'];return {'access-control-allow-origin':allowed.includes(o)?o:'null','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type,authorization,apikey,x-client-info','vary':'Origin'};};
const allowed=(req:Request)=>{const origin=req.headers.get('origin');return !origin||[...(Deno.env.get('ALLOWED_ORIGINS')||'').split(',').map(x=>x.trim()),'https://bryan-pb.github.io'].includes(origin);};
const db=()=>{const url=Deno.env.get('SUPABASE_URL');const key=Deno.env.get('SUPABASE_SECRET_KEY')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');if(!url||!key)throw Error('Missing private configuration');return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});};
async function hash(secret:string,value:string){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return [...new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)))].map(b=>b.toString(16).padStart(2,'0')).join('');}

Deno.serve(async(req:Request)=>{
 const h=cors(req);if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
 if(req.method!=='POST')return json({error:'Método no permitido'},405,h);
 if(!allowed(req))return json({error:'Origen no autorizado'},403,h);
 try{
 const secret=Deno.env.get('ACCESS_HASH_SECRET');
 if(!secret||secret.length<32)return json({error:'Función sin configurar'},503,h);
 const body=await req.json();const code=String(body.codigo||'').trim().toUpperCase();
 if(!/^[A-HJ-NP-Z2-9]{20}$/.test(code))return json({error:'Código inválido (20 caracteres)'},422,h);
 const ip=req.headers.get('cf-connecting-ip')||req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown';
 const sup=db();
 const [codeHash,ipHash]=await Promise.all([hash(secret,'codigo:'+code),hash(secret,'carpeta:'+ip)]);
 const {data:decision,error}=await sup.rpc('check_folder_access',{p_code_hash:codeHash,p_ip_hash:ipHash});
 if(error)throw error;
 if(!decision?.ok)return json({error:decision?.bloqueado?'Acceso bloqueado durante 15 minutos.':'Código incorrecto o vencido.',bloqueado:!!decision?.bloqueado,restantes:decision?.restantes??0},decision?.bloqueado?429:403,h);
 const id=decision.proyecto_id;
 const {data:project,error:pe}=await sup.from('proyecto').select('id,nombre,descripcion,comuna,estado,actualizado_en').eq('id',id).single();if(pe)throw pe;
 const [photo,doc]=await Promise.all([sup.from('foto_proyecto').select('id,descripcion,semana,ruta_storage,subida_en').eq('proyecto_id',id),sup.from('documento_proyecto').select('id,nombre,tipo,ruta_storage').eq('proyecto_id',id).eq('visible_cliente',true)]);
 if(photo.error||doc.error)throw photo.error||doc.error;
 const photos=await Promise.all((photo.data||[]).map(async(p:any)=>{const {data}=await sup.storage.from('proyectos').createSignedUrl(p.ruta_storage,300);return data?{id:p.id,descripcion:p.descripcion,semana:p.semana,url:data.signedUrl}:null;}));
 const docs=await Promise.all((doc.data||[]).map(async(d:any)=>{const {data}=await sup.storage.from('proyectos').createSignedUrl(d.ruta_storage,300);return data?{id:d.id,nombre:d.nombre,tipo:d.tipo,url:data.signedUrl}:null;}));
 return json({ok:true,proyecto:project,fotos:photos.filter(Boolean),documentos:docs.filter(Boolean),enlaces_expiran_segundos:300},200,h);
 }catch(err){console.error('project-access',err);return json({error:'No se pudo consultar la carpeta'},500,h);}
});