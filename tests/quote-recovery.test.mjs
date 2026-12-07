import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {keyedHash} from '../supabase/functions/_shared/core.ts';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('HMAC de recibo depende de UUID, secreto efímero y datos originales',async()=>{
 const secret='prueba-sin-valor-productivo-access-hash-secret';
 const id='a1659bf2-b422-4f6a-8a1e-16c77cc1e86b';
 const proofA='0'.repeat(64),proofB='f'.repeat(64);
 const hash=(proof,nombre)=>keyedHash(secret,'sefel-quote-receipt:'+id+':'+proof+':'+JSON.stringify({nombre}));
 assert.equal((await hash(proofA,'María')).length,64);
 assert.notEqual(await hash(proofA,'a@example.test'),await hash(proofB,'a@example.test'));
 assert.notEqual(await hash(proofA,'a@example.test'),await hash(proofA,'Pedro'));
});
test('el navegador genera prueba aleatoria de 256 bits y no la cambia al reintentar',()=>{
 const app=read('frontend_estatico/app.js');
 assert.match(app,/quoteRequestId=crypto\.randomUUID\(\),quoteRequestProof=\[\.\.\.crypto\.getRandomValues\(new Uint8Array\(32\)\)\]/);
 assert.match(app,/body\.set\('submission_id',quoteRequestId\)/);
 assert.match(app,/body\.set\('submission_proof',quoteRequestProof\)/);
 assert.match(app,/quoteRequestId=crypto\.randomUUID\(\);\s*quoteRequestProof=/);
 assert.equal((app.match(/quoteRequestProof=\[\.\.\.crypto\.getRandomValues\(new Uint8Array\(32\)\)\]/g)||[]).length,2);
 assert.match(read('frontend_estatico/config.js'),/quoteReceiptRecovery:\s*false/);
});
test('la Edge solo devuelve recibo si coinciden UUID y prueba privada',()=>{
 const submit=read('supabase/functions/submit-request/index.ts');
 assert.match(submit,/ENABLE_QUOTE_RECEIPTS'\)==='true'/);
 assert.match(submit,/\/\^\[a-f0-9\]\{64\}\$\/\.test\(suppliedProof\)/);
 assert.match(submit,/sefel_quote_receipt_lookup/);
 assert.match(submit,/sefel-quote-receipt:/);
 assert.match(submit,/const requestManifest=JSON\.stringify/);
 assert.match(submit,/files:form\.getAll\('archivos'\)/);
 assert.match(submit,/suppliedProof\+':'\+requestManifest/);
 assert.match(submit,/p_id:id,p_proof_hash:proofHash/);
 assert.match(submit,/if\(existing\?\.folio&&existing\?\.id===id\)/);
 const lookup=submit.indexOf('sefel_quote_receipt_lookup');
 const turnstile=submit.indexOf('REQUIRE_TURNSTILE');
 assert.ok(lookup>0&&turnstile>lookup,'recuperar folio existente antes de repetir captcha y adjuntos');
 assert.match(submit,/sefel_quote_request_once/);
 assert.match(submit,/if\(record\?\.replayed===true\)/);
});
test('SQL garantiza atomicidad y controla carreras con mismo UUID',()=>{
 const sql=read('docs/sql/recuperacion_cotizacion_staging.sql');
 assert.match(sql,/CREATE TABLE IF NOT EXISTS sefel_private\.quote_receipt/);
 assert.match(sql,/proof_hash text NOT NULL/);
 assert.match(sql,/pg_catalog\.pg_advisory_xact_lock/);
 assert.match(sql,/v_previous\.proof_hash<>p_proof_hash/);
 assert.match(sql,/v_previous\.response \|\| jsonb_build_object\('replayed',true\)/);
 assert.match(sql,/v_result=public\.create_request_v5/);
 const requestPos=sql.indexOf('v_result=public.create_request_v5');
 const receiptPos=sql.indexOf('INSERT INTO sefel_private.quote_receipt(id,proof_hash,response)');
 assert.ok(receiptPos>requestPos,'registro y comprobante deben estar en la misma transacción');
 assert.match(sql,/ALTER TABLE sefel_private\.quote_receipt ENABLE ROW LEVEL SECURITY/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.sefel_quote_receipt_lookup\(uuid,text\) FROM PUBLIC, anon, authenticated/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.sefel_quote_request_once\(uuid,text,jsonb\) FROM PUBLIC, anon, authenticated/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.sefel_quote_receipt_lookup\(uuid,text\) TO service_role/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.sefel_quote_request_once\(uuid,text,jsonb\) TO service_role/);
});
