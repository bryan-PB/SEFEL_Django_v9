import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const frontend=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const turnstile=read('frontend_estatico/turnstile-config.js');
const core=read('supabase/functions/_shared/core.ts');
const invite=read('supabase/functions/staff-management/index.ts');
const submit=read('supabase/functions/submit-request/index.ts');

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
});

test('Invitaciones mantienen Netlify y añaden destino GitHub Pages',()=>{
 assert.match(invite,/origin==='https:\/\/bryan-pb\.github\.io'/);
 assert.match(invite,/https:\/\/bryan-pb\.github\.io\/SEFEL_Django_v9\//);
 assert.match(invite,/https:\/\/sefel-django-v9\.netlify\.app\//);
});
