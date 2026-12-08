import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const frontend=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const turnstile=read('frontend_estatico/turnstile-config.js');
const core=read('supabase/functions/_shared/core.ts');
const invite=read('supabase/functions/staff-management/index.ts');
const submit=read('supabase/functions/submit-request/handler.ts');
const submitEntry=read('supabase/functions/submit-request/index.ts');

test('Netlify, Django y GitHub Pages mantienen un mismo flujo de autenticación',()=>{
 assert.equal(frontend,django);
 assert.ok(frontend.includes('resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname})'));
 assert.ok(!frontend.includes("resetPasswordForEmail(email,{redirectTo:'https://sefel-django-v9.netlify.app/'})"));
});

test('GitHub Pages publica una clave pública Turnstile y jamás un secreto',()=>{
 assert.match(turnstile,/turnstileSiteKey = window\.SEFEL_CONFIG\.turnstileSiteKey \|\| "0x[A-Za-z0-9_-]+"/);
 assert.doesNotMatch(turnstile,/TURNSTILE_SECRET|service_role|GMAIL_CLIENT_SECRET|MAIL_DISPATCH_SECRET/);
});

test('Las cuatro funciones admiten únicamente el origen esperado de Pages',()=>{
 assert.ok(core.includes("PAGES_ORIGIN='https://bryan-pb.github.io'"));
 assert.ok(core.includes('allow.includes(o)')||core.includes('allow.includes(o)'));
 for(const name of ['project-access','admin-project-code']){
  const content=read('supabase/functions/'+name+'/index.ts');
  assert.match(content,/https:\/\/bryan-pb\.github\.io/);
  assert.doesNotMatch(content,/'access-control-allow-origin':'\*'/);
 }
 assert.match(submit,/'bryan-pb\.github\.io'/);
 assert.match(submitEntry,/Deno\.serve\(createSubmitHandler\(/);
});

test('Invitaciones mantienen Netlify y añaden destino GitHub Pages',()=>{
 assert.match(invite,/origin==='https:\/\/bryan-pb\.github\.io'/);
 assert.match(invite,/https:\/\/bryan-pb\.github\.io\/SEFEL_Django_v9\//);
 assert.match(invite,/https:\/\/sefel-django-v9\.netlify\.app\//);
});

const fallbackHtml=read('frontend_estatico/404.html');
const fallbackJs=read('frontend_estatico/404-redirect.js');
const pagesWorkflow=read('.github/workflows/publicar-pages.yml');

function resolveUnknownPath(pathname, search='', hash=''){
 const destinations=[];
 const notice={textContent:''};
 const location={
  origin:'https://bryan-pb.github.io',pathname,search,hash,
  replace:url=>destinations.push(url)
 };
 runInNewContext(fallbackJs,{
  window:{location},
  URL,URLSearchParams,
  document:{getElementById:id=>id==='redirect-status'?notice:null}
 });
 return {destinations,notice};
}

test('La página 404 corporativa se publica en la raíz del sitio',()=>{
 assert.match(fallbackHtml,/<html lang="es">/);
 assert.match(fallbackHtml,/src="\/SEFEL_Django_v9\/404-redirect\.js"/);
 assert.match(fallbackHtml,/href="\/SEFEL_Django_v9\/"/);
 assert.match(fallbackHtml,/href="\/SEFEL_Django_v9\/#cotizar"/);
 assert.match(fallbackHtml,/href="\/SEFEL_Django_v9\/#admin"/);
 assert.match(fallbackHtml,/name="robots" content="noindex, nofollow"/);
 assert.match(pagesWorkflow,/test -s _site\/404\.html/);
 assert.match(pagesWorkflow,/test -s _site\/404-redirect\.js/);
});

test('Una dirección inventada recupera el inicio sin ciclos de redirección',()=>{
 const result=resolveUnknownPath('/SEFEL_Django_v9/a');
 assert.deepEqual(result.destinations,['https://bryan-pb.github.io/SEFEL_Django_v9/']);
 const nested=resolveUnknownPath('/SEFEL_Django_v9/prueba/que-no-existe');
 assert.deepEqual(nested.destinations,['https://bryan-pb.github.io/SEFEL_Django_v9/']);
});

test('Rutas reconocibles van a la sección correcta y no a una página inexistente',()=>{
 const cases={
  '/SEFEL_Django_v9/servicios':'#servicios',
  '/SEFEL_Django_v9/portafolio':'#portafolio',
  '/SEFEL_Django_v9/intranet':'#admin',
  '/SEFEL_Django_v9/registro':'#admin',
  '/SEFEL_Django_v9/solicitar-cotizacion':'#cotizar'
 };
 for(const [pathname,hash] of Object.entries(cases)){
  const {destinations}=resolveUnknownPath(pathname);
  assert.deepEqual(destinations,['https://bryan-pb.github.io/SEFEL_Django_v9/'+hash]);
 }
});

test('Se conservan fragmentos de recuperación de Supabase Auth sin exponerlos a otro origen',()=>{
 const result=resolveUnknownPath('/SEFEL_Django_v9/ruta-incorrecta','','#access_token=token-demo&type=recovery');
 assert.deepEqual(result.destinations,['https://bryan-pb.github.io/SEFEL_Django_v9/#access_token=token-demo&type=recovery']);
});

test('Los parámetros arbitrarios no provocan redirecciones externas',()=>{
 const result=resolveUnknownPath('/SEFEL_Django_v9/a','?redirect=https://example.invalid/otra');
 assert.deepEqual(result.destinations,['https://bryan-pb.github.io/SEFEL_Django_v9/']);
 assert.doesNotMatch(fallbackJs,/window\.location\s*=\s*(?:search|hash)/);
});

test('Si falta el index no se crea un bucle y se mantiene un acceso manual',()=>{
 const result=resolveUnknownPath('/SEFEL_Django_v9/');
 assert.deepEqual(result.destinations,[]);
 assert.match(result.notice.textContent,/no pudo cargar el inicio/);
});

test('Se preservan parámetros de respuesta de Auth cuando la ruta está mal escrita',()=>{
 const result=resolveUnknownPath('/SEFEL_Django_v9/incorrecto','?code=ejemplo-codigo');
 assert.deepEqual(result.destinations,['https://bryan-pb.github.io/SEFEL_Django_v9/?code=ejemplo-codigo']);
});
