import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('build de producción conserva modo live y deja deshabilitadas migraciones pendientes',()=>{
 const window={};
 runInNewContext(read('_public_dist/config.js'),{window});
 const c=window.SEFEL_CONFIG;
 assert.equal(c.mode,'live');
 assert.ok(/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c.supabaseUrl));
 assert.match(c.publishableKey,/^sb_publishable_/);
 assert.equal(c.quoteEmailVerification,false);
 assert.equal(c.quoteReceiptRecovery,false);
 assert.equal(c.allowQuoteDocx,false);
});

test('la integración de backend se mantiene con las acciones publicadas',()=>{
 const source=read('frontend_estatico/app.js');
 assert.match(source,/invokeFunction\('submit-request',body\)/);
 assert.match(source,/invokeFunction\('staff-management',\{\s*action:'invite'/);
 assert.match(source,/sb\.rpc\('list_registered_clients_v2',params\)/);
 assert.match(source,/if\(error\?\.code==='PGRST202'\)/);
 assert.match(source,/if\(quoteSubmissionInFlight\)return/);
 assert.equal(source,read('static/sefel/js/app.js'));
});

test('la publicación no exige habilitar Edge de OTP ni DOCX en el navegador',()=>{
 const content=read('_public_dist/index.html');
 assert.match(content,/id="req-files"/);
 assert.match(content,/id="registered-clients-body"/);
 assert.match(content,/id="login-resend-confirmation"/);
 assert.match(read('frontend_estatico/validaciones.js'),/allowDocx=false/);
 assert.equal(read('frontend_estatico/validaciones.js'),read('static/sefel/js/validaciones.js'));
});
