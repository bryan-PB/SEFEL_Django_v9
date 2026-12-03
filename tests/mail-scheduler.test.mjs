import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const worker=read('supabase/functions/mail-worker/index.ts');
const setup=read('supabase/migrations/20261203_sefel_mail_cron_prepare.sql');
const activation=read('supabase/migrations/20261203_sefel_mail_cron_activate.sql');

test('El worker mantiene el secreto de envío inmediato, validado en el servidor',()=>{
 assert.match(worker,/req\.headers\.get\('x-internal-secret'\)===secret/);
 assert.match(worker,/secret\.length>=32/);
 assert.match(worker,/req\.method!=='POST'/);
});
test('El token programado requiere formato seguro y validación RPC con privilegios de servidor',()=>{
 assert.match(worker,/req\.headers\.get\('x-scheduler-token'\)/);
 assert.match(worker,/\^\[a-f0-9\]\{64\}\$/);
 assert.match(worker,/\.rpc\('sefel_verify_mail_scheduler'/);
 assert.match(setup,/SECURITY DEFINER/);
 assert.match(setup,/SET search_path=''/);
 assert.match(setup,/REVOKE ALL ON FUNCTION public\.sefel_verify_mail_scheduler/);
 assert.match(setup,/GRANT EXECUTE ON FUNCTION public\.sefel_verify_mail_scheduler\(text\) TO service_role/);
});
test('Nunca se guarda una credencial concreta en migraciones ni en GitHub',()=>{
 assert.match(setup,/extensions\.gen_random_bytes\(32\)/);
 assert.match(setup,/vault\.create_secret/);
 assert.match(activation,/vault\.decrypted_secrets/);
 assert.doesNotMatch(setup+activation,/x-internal-secret',\s*'[0-9a-f]{32,}/);
});
test('Cron programa llamadas POST firmadas con Vault solo cada 5 minutos',()=>{
 assert.match(activation,/cron\.schedule/);
 assert.match(activation,/2-59\/5 \* \* \* \*/);
 assert.match(activation,/net\.http_post/);
 assert.match(activation,/https:\/\/jxnzolkwexymmtsypnix\.supabase\.co\/functions\/v1\/mail-worker/);
 assert.match(activation,/'x-scheduler-token'/);
});
test('Solo se reclaman notificaciones en cola y nunca se reenvían enviadas explícitamente',()=>{
 assert.match(worker,/sup\.rpc\('claim_notifications'/);
 assert.match(worker,/estado:'enviada'/);
});
