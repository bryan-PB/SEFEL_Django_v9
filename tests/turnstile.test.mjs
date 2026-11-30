import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHostnames,isValidTurnstileResult} from '../supabase/functions/_shared/turnstile.ts';

test('extrae hostnames admitidos sin aceptar comodines',()=>{
 assert.deepEqual(parseHostnames('sefel-django-v9.netlify.app, bryan-pb.github.io, *, http://malicioso.com'),
 ['sefel-django-v9.netlify.app','bryan-pb.github.io']);
});
const hosts=['sefel-django-v9.netlify.app'];
const ok={success:true,hostname:'sefel-django-v9.netlify.app',action:'sefel_cotizacion'};
test('acepta captcha aprobado para el dominio y la accion',()=> assert.equal(isValidTurnstileResult(ok,hosts),true));
test('rechaza un token fallido',()=> assert.equal(isValidTurnstileResult({...ok,success:false},hosts),false));
test('rechaza tokens de un dominio distinto',()=> assert.equal(isValidTurnstileResult({...ok,hostname:'otro.netlify.app'},hosts),false));
test('rechaza tokens con otra accion',()=> assert.equal(isValidTurnstileResult({...ok,action:'login'},hosts),false));
test('rechaza respuestas incompletas',()=>{
 assert.equal(isValidTurnstileResult(null,hosts),false);
 assert.equal(isValidTurnstileResult({success:true},hosts),false);
});
