import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {keyedHash} from '../supabase/functions/_shared/core.ts';
import {fileManifestWithDigests} from '../supabase/functions/_shared/file-manifest.ts';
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
 assert.match(submit,/const requestManifest=receiptsEnabled\?JSON\.stringify/);
 assert.match(submit,/files:await fileManifestWithDigests\(files as File\[\]\)/);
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


test('huella de adjuntos distingue archivos con mismo nombre, MIME y tamaño',async()=>{
 const a=new File(['ABCDE'],'plano.pdf',{type:'application/pdf'});
 const b=new File(['ABCDF'],'plano.pdf',{type:'application/pdf'});
 const first=await fileManifestWithDigests([a]);
 const changed=await fileManifestWithDigests([b]);
 assert.equal(first[0].name,changed[0].name);
 assert.equal(first[0].size,changed[0].size);
 assert.equal(first[0].type,changed[0].type);
 assert.notEqual(first[0].sha256,changed[0].sha256);
 assert.equal(first[0].sha256,(await fileManifestWithDigests([a]))[0].sha256);
});
test('servidor comprueba cantidades y pesos antes de leer bytes para SHA',()=>{
 const submit=read('supabase/functions/submit-request/index.ts');
 const files=submit.indexOf("const files=form.getAll('archivos')");
 const limitCount=submit.indexOf("if(files.length>3)",files);
 const limitSize=submit.indexOf("if(file.size===0||file.size>MAX_FILE)",files);
 const limitTotal=submit.indexOf("if(total>MAX_TOTAL)",files);
 const digest=submit.indexOf('await fileManifestWithDigests(files as File[])');
 const recovery=submit.indexOf("admin.rpc('sefel_quote_receipt_lookup'");
 assert.ok(files>0&&limitCount>files&&limitSize>limitCount&&limitTotal>limitSize);
 assert.ok(digest>limitTotal&&recovery>digest);
});
