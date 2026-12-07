import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('vista previa de Netlify no se conecta a usuarios ni cotizaciones reales',()=>{
 const source=read('_public_dist/config.js');
 const context={window:{}};
 runInNewContext(source,context);
 const cfg=context.window.SEFEL_CONFIG;
 assert.equal(cfg.mode,'demo');
 assert.equal(cfg.supabaseUrl,'');
 assert.equal(cfg.publishableKey,'');
 assert.equal(cfg.turnstileSiteKey,'');
 assert.equal(cfg.quoteEmailVerification,false);
 assert.equal(cfg.quoteReceiptRecovery,false);
 assert.equal(cfg.allowQuoteDocx,false);
 assert.doesNotMatch(source,/sb_publishable_|jxnzolkwexymmtsypnix|service_role|GMAIL_CLIENT_SECRET/);
});

test('se mantiene HTML y manejo de rutas 404 de Netlify en preview',()=>{
 const html=read('_public_dist/index.html');
 const errorPage=read('_public_dist/404.html');
 const redirect=read('_public_dist/404-redirect.js');
 assert.match(html,/src="\.\/config\.js"/);
 assert.match(html,/id="req-files"/);
 assert.match(errorPage,/href="\/#cotizar"/);
 assert.match(redirect,/var root='\/';/);
});

test('el preview usa demostración local y no inicia un cliente Supabase',()=>{
 const app=read('_public_dist/app.js');
 assert.match(app,/const demo=cfg\.mode!=='live'/);
 assert.match(app,/if\(demo\).*?VISTA PREVIA/s);
 assert.match(app,/else\{const connected=initSupabase\(\)/);
});
