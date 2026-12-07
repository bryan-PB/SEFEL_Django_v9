import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const djangoApp=read('static/sefel/js/app.js');
const page=read('frontend_estatico/index.html');
const djangoPage=read('core/templates/core/index.html');
const publicConfig=read('frontend_estatico/config.js');
const djangoConfig=read('static/sefel/js/config.js');

test('Word no se ofrece hasta actualizar Edge, PostgreSQL y Storage',()=>{
 for(const config of [publicConfig,djangoConfig]){
  assert.match(config,/allowQuoteDocx:\s*false/);
  assert.match(config,/quoteEmailVerification:\s*false/);
  assert.match(config,/quoteReceiptRecovery:\s*false/);
 }
 for(const html of [page,djangoPage]){
  const quoteInput=html.match(/<input[^>]*id="req-files"[^>]*>/)?.[0];
  assert.ok(quoteInput,'Debe existir selector de adjuntos de cotización');
  assert.match(quoteInput,/accept="\.jpg,\.jpeg,\.png,\.pdf,/);
  assert.doesNotMatch(quoteInput,/docx/i);
  assert.match(html,/<p id="req-file-types">JPG, PNG o PDF/);
 }
 assert.equal(app,djangoApp);
 assert.match(app,/const allowDocx=cfg\.allowQuoteDocx===true/);
 assert.match(app,/allowDocx:cfg\.allowQuoteDocx===true/);
 assert.match(app,/const validExtension=allowDocx\?/);
 assert.match(app,/\$\('req-files'\)\.accept=quoteDocxEnabled/);
 assert.match(read('frontend_estatico/validaciones.js'),/allowDocx=false/);
 assert.equal(read('frontend_estatico/validaciones.js'),read('static/sefel/js/validaciones.js'));
});

function route(script,pathname,origin='https://sefel-django-v9.netlify.app',search='',hash=''){
 const destinations=[],notice={textContent:''};
 const location={pathname,origin,search,hash,replace(url){destinations.push(url);}};
 runInNewContext(script,{window:{location},document:{getElementById:()=>notice},URL,URLSearchParams});
 return {destinations,notice};
}

test('Edge y trabajador de correos no requieren migraciones pendientes al publicarse',()=>{
 const submit=read('supabase/functions/submit-request/index.ts');
 const mail=read('supabase/functions/mail-worker/index.ts');
 assert.match(submit,/ENABLE_QUOTE_DOCX'\)==='true'/);
 assert.match(submit,/mime===DOCX_MIME&&!quoteDocxEnabled/);
 assert.match(submit,/supportedFormats=quoteDocxEnabled\?/);
 assert.match(mail,/ENABLE_QUOTE_CONTACT_SNAPSHOTS'\)==='true'/);
 assert.match(mail,/\? 'folio,comuna,prioridad,urgente,contacto_nombre/);
 assert.match(mail,/: 'folio,comuna,prioridad,urgente,servicio:/);
});

test('Netlify genera sus archivos 404 en la raíz sin prefijo ajeno',()=>{
 const html=read('_public_dist/404.html');
 const js=read('_public_dist/404-redirect.js');
 assert.match(html,/src="\/404-redirect\.js"/);
 assert.match(html,/href="\/assets\/favicon\.png"/);
 assert.match(html,/href="\/#cotizar"/);
 assert.match(html,/href="\/#admin"/);
 assert.doesNotMatch(html,/\/SEFEL_Django_v9\//);
 assert.match(js,/var root='\/';/);
 assert.doesNotMatch(js,/\/SEFEL_Django_v9\//);
});

test('Netlify recupera rutas válidas y enlaces Auth en el propio dominio',()=>{
 const script=read('_public_dist/404-redirect.js');
 assert.deepEqual(route(script,'/intranet').destinations,
  ['https://sefel-django-v9.netlify.app/#admin']);
 assert.deepEqual(route(script,'/solicitar-cotizacion').destinations,
  ['https://sefel-django-v9.netlify.app/#cotizar']);
 assert.deepEqual(route(script,'/ruta-falsa').destinations,
  ['https://sefel-django-v9.netlify.app/']);
 assert.deepEqual(route(script,'/otro','https://sefel-django-v9.netlify.app','?redirect=https://evil.invalid').destinations,
  ['https://sefel-django-v9.netlify.app/']);
 assert.deepEqual(route(script,'/sin-acceso','https://sefel-django-v9.netlify.app',
  '?code=codigo-de-prueba').destinations,
  ['https://sefel-django-v9.netlify.app/?code=codigo-de-prueba']);
 assert.deepEqual(route(script,'/').destinations,[]);
});

test('GitHub Pages conserva rutas independientes, sin modificar originales',()=>{
 const html=read('frontend_estatico/404.html');
 const js=read('frontend_estatico/404-redirect.js');
 assert.match(html,/src="\/SEFEL_Django_v9\/404-redirect\.js"/);
 assert.match(js,/var root='\/SEFEL_Django_v9\/';/);
 assert.deepEqual(route(js,'/SEFEL_Django_v9/intranet','https://bryan-pb.github.io')
  .destinations,['https://bryan-pb.github.io/SEFEL_Django_v9/#admin']);
});
