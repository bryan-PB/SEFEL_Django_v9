import {createClient} from 'npm:@supabase/supabase-js@2';
import {getAdminClient} from '../_shared/core.ts';
import {createEmailChallengeHandler} from './handler.ts';
Deno.serve(createEmailChallengeHandler({createAdmin:()=>getAdminClient(createClient),fetcher:fetch}));
