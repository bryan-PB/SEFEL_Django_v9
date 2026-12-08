import {createClient} from 'npm:@supabase/supabase-js@2';
import {getAdminClient} from '../_shared/core.ts';
import {createSubmitHandler} from './handler.ts';
Deno.serve(createSubmitHandler({createAdmin:()=>getAdminClient(createClient),fetcher:fetch}));
