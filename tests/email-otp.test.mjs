import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 makeEmailCode,normalizedEmail,validEmailCode,validChallengeId,
 checkEmailOtpSecret,hashEmail,hashCode,OTP_VALIDITY_SECONDS
} from '../supabase/functions/_shared/email-otp.ts';

const file=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('OTP criptográfico de seis dígitos, incluidos ceros iniciales',()=>{
 assert.equal(makeEmailCode(()=>Uint32Array.of(9)),'000009');
 assert.equal(makeEmailCode(()=>Uint32Array.of(123456)),'123456');
 assert.match(makeEmailCode(),/^\d{6}$/);
 assert.equal(OTP_VALIDITY_SECONDS,600);
});
test('rechaza código vacío, largo o letras, y verifica UUID v4',()=>{
 for(const value of ['','12345','1234567','ABC123'])assert.equal(validEmailCode(value),false);
 assert.equal(validEmailCode('012345'),true);
 assert.equal(validChallengeId('a1659bf2-b422-4f6a-8a1e-16c77cc1e86b'),true);
 assert.equal(validChallengeId('../solicitud'),false);
});
test('normaliza correo y no confunde dominio plausible con buzón comprobado',()=>{
 assert.equal(normalizedEmail(' Prueba@EMPRESA.CL '),'prueba@empresa.cl');
 assert.equal(normalizedEmail('no-es-correo'),null);
 assert.equal(normalizedEmail('caca@popo.cl'),'caca@popo.cl');
});
test('HMAC asocia el código al desafío y al correo',async()=>{
 const secret='clave-de-prueba-sefel-que-no-es-de-produccion-012345';
 assert.equal(checkEmailOtpSecret(secret),true);
 const id='a1659bf2-b422-4f6a-8a1e-16c77cc1e86b';
 const a=await hashCode(secret,id,'123456');
 const b=await hashCode(secret,id,'000001');
 assert.notEqual(a,b);
 assert.equal(a.length,64);
 assert.notEqual(await hashEmail(secret,'user1@example.test'),await hashEmail(secret,'user2@example.test'));
});
test('RPC OTP no se concede a roles públicos y usa bloqueo al consumir',()=>{
 const sql=file('docs/sql/email_verificacion_cotizaciones_staging.sql');
 assert.match(sql,/revoke all on function public\.sefel_quote_email_start\([\s\S]*?from public, anon, authenticated/i);
 assert.match(sql,/grant execute on function public\.sefel_quote_email_consume\(uuid,text,text,text\) to service_role/i);
 assert.match(sql,/revoke all on function public\.sefel_quote_email_precheck\(uuid,text,text,uuid\) from public, anon, authenticated/i);
 assert.match(sql,/grant execute on function public\.sefel_quote_email_precheck\(uuid,text,text,uuid\) to service_role/i);
 assert.match(sql,/prechecks smallint not null default 0 check \(prechecks between 0 and 3\)/i);
 assert.match(sql,/submission_id uuid/i);

 assert.match(sql,/for update/);
 assert.match(sql,/consumed_at is not null/);
 assert.match(sql,/attempts>=5/);
 assert.match(sql,/expires_at<=now\(\)/);
 const wrongCode=sql.indexOf("if row_data.code_hash<>p_code_hash then");
 const rateCount=sql.indexOf("public.check_and_record_submission(p_rate_hash)");
 const marked=sql.indexOf("set consumed_at=now(), attempts=attempts+1");
 assert.ok(wrongCode>0&&wrongCode<rateCount&&rateCount<marked,
  'solo después de validar el código debe descontarse cuota de cotizaciones');
 assert.match(sql,/update sefel_private\.quote_email_challenge\s+set consumed_at=now\(\)\s+where id=p_id and consumed_at is null/);

 assert.doesNotMatch(sql,/grant (?:all|select|insert|update) on sefel_private\.quote_email_challenge to (?:anon|authenticated)/i);
});
test('la verificación permanece desactivada hasta configurar staging',()=>{
 const config=file('frontend_estatico/config.js');
 const app=file('frontend_estatico/app.js');
 const submit=file('supabase/functions/submit-request/index.ts');
 const challenge=file('supabase/functions/quote-email-challenge/index.ts');
 const form=file('frontend_estatico/index.html');
 assert.match(config,/quoteEmailVerification:\s*false/);
 assert.match(challenge,/ENABLE_QUOTE_EMAIL_OTP'\)!=='true'/);
 assert.match(submit,/ENABLE_QUOTE_EMAIL_OTP'\)==='true'/);
 assert.match(challenge,/isValidTurnstileResult/);
 assert.match(challenge,/sefel_quote_email_start/);
 assert.match(submit,/sefel_quote_request_verified_once/);
 assert.doesNotMatch(submit,/admin\.rpc\('sefel_quote_email_consume'/);
 assert.match(submit,/if\(!emailOtpEnabled\)\{/);
 assert.match(submit,/p_rate_hash:ipHash/);
 assert.match(submit,/record\?\.verification_status==='rate_limited'/);
 assert.match(submit,/record\?\.verification_status==='invalid'/);
 assert.match(submit,/if\(emailOtpEnabled&&!receiptsEnabled\)/);

 assert.match(app,/quoteEmailChallenge/);
 assert.match(app,/quote-email-challenge/);
 assert.match(form,/id="request-email-verification" hidden/);
 assert.match(form,/id="req-email-otp"/);
 assert.match(submit,/fields:\{email_otp_code:/);
});


test('OTP se consume en la misma transacción que la cotización definitiva',()=>{
 const sql=file('docs/sql/recuperacion_cotizacion_staging.sql');
 const submit=file('supabase/functions/submit-request/index.ts');
 const start=sql.indexOf('CREATE OR REPLACE FUNCTION public.sefel_quote_request_verified_once');
 assert.ok(start>0);
 const wrapper=sql.slice(start);
 const consume=wrapper.indexOf('v_status=public.sefel_quote_email_consume');
 const create=wrapper.indexOf('v_result=public.sefel_quote_request_once');
 assert.ok(consume>0&&create>consume);
 assert.match(wrapper,/pg_catalog\.pg_advisory_xact_lock/);
 assert.match(wrapper,/GRANT EXECUTE ON FUNCTION public\.sefel_quote_request_verified_once\(uuid,text,jsonb,uuid,text,text,text\)\s+TO service_role/i);
 assert.match(submit,/otpContext=\{challengeId,emailHash,codeHash\}/);
 assert.match(submit,/admin\.rpc\('sefel_quote_email_precheck'/);
 const precheckIndex=submit.indexOf("admin.rpc('sefel_quote_email_precheck'");
 const storageIndex=submit.indexOf("admin.storage.from('adjuntos').upload");
 assert.ok(precheckIndex>0&&storageIndex>precheckIndex,'No subir archivos antes de comprobar OTP');
 assert.match(wrapper,/AND submission_id=p_id AND prechecks>0/);

 assert.match(submit,/admin\.rpc\('sefel_quote_request_verified_once'/);
});


test('la prevalidación limita los reintentos y vincula el código a un UUID único',()=>{
 const sql=file('docs/sql/email_verificacion_cotizaciones_staging.sql');
 const pre=sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.sefel_quote_email_precheck'));
 assert.match(pre,/row_data\.prechecks>=3/);
 assert.match(pre,/row_data\.submission_id<>p_quote_id/);
 assert.match(pre,/set attempts=attempts\+1/i);
 assert.match(pre,/submission_id=coalesce\(submission_id,p_quote_id\)/);
 const contract=file('tests/sql/contracts.sql');
 assert.match(contract,/El mismo código se vinculó a otra cotización/);
 assert.match(contract,/El desafío permite más de 3 subidas válidas/);
});
