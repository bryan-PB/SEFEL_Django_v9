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
 const tok=(req.headers.get('authorization')||'').replace(/^Bearer\s+/,'');
 if(!tok)return json({error:'Inicia sesión'},401,h);
 const sup=db();const {data:{user},error}=await sup.auth.getUser(tok);
 if(error||!user)return json({error:'Sesión inválida'},401,h);
 const {data:profile}=await sup.from('administrador').select('rol,activo').eq('id',user.id).maybeSingle();
 if(profile?.rol!=='administrador'||!profile.activo)return json({error:'Sin permiso'},403,h);
 const body=await req.json();const id=String(body.proyecto_id||'');
 if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:'Proyecto inválido'},422,h);
 const {data:project}=await sup.from('proyecto').select('id').eq('id',id).maybeSingle();
 if(!project)return json({error:'Proyecto inexistente'},404,h);
 const secret=Deno.env.get('ACCESS_HASH_SECRET');if(!secret||secret.length<32)return json({error:'Función aún sin configurar'},503,h);
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';const bytes=crypto.getRandomValues(new Uint8Array(20));
 const code=[...bytes].map(x=>alphabet[x&31]).join('');const codeHash=await hash(secret,'codigo:'+code);
 const expires=new Date(Date.now()+90*86400000).toISOString();
 const {error:err}=await sup.rpc('rotate_project_code',{p_project_id:id,p_code_hash:codeHash,p_expira_en:expires});
 if(err)throw err;
 return json({ok:true,codigo:code,expira_en:expires},200,h);
 }catch(err){console.error('admin-project-code',err);return json({error:'No se pudo generar el código'},500,h);}
});