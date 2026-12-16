import {createClient} from 'npm:@supabase/supabase-js@2';
import {getAdminClient} from '../_shared/core.ts';
import {createClientRequestAccessHandler} from './handler.ts';

function getUserClient(authorization:string){
 const url=Deno.env.get('SUPABASE_URL');
 const key=Deno.env.get('SUPABASE_ANON_KEY')||Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
 if(!url||!key)throw new Error('Falta configuración pública de Supabase');
 return createClient(url,key,{
  global:{headers:{Authorization:authorization}},
  auth:{persistSession:false,autoRefreshToken:false}
 });
}

Deno.serve(createClientRequestAccessHandler({
 createAdmin:()=>getAdminClient(createClient),
 createUser:getUserClient,
 fetcher:fetch
}));
