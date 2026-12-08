import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {normalizePhone,validPhone,validateRequest} from '../supabase/functions/_shared/core.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ctx={};runInNewContext(read('frontend_estatico/validaciones.js'),ctx);
const V=ctx.SEFEL_VALIDATORS,app=read('frontend_estatico/app.js');
test('Teléfonos nacionales, prefijo internacional y formato: paridad navegador/servidor',()=>{
 for(const [raw,expected] of [['9 1234 5678','+56912345678'],['+56 9 1234 5678','+56912345678'],['56912345678','+56912345678'],['+56 2 2345 6789','+56223456789'],['41 234 5678','+56412345678']]){
  assert.equal(V.phone(raw),null);assert.equal(V.normalizePhone(raw),expected);assert.equal(normalizePhone(raw),expected);assert.equal(validPhone(raw),true);
 }
 for(const raw of ['+56254215263212','91234567','9123456789','+54 9 1234 5678','+56911111111','987654321','+56 0 1234 5678','9abc12345678','+56+56912345678','']){
  assert.ok(V.phone(raw),raw);assert.equal(normalizePhone(raw),null,raw);assert.equal(validPhone(raw),false,raw);
 }
 assert.equal(V.formatPhone('+56912345678'),'+56 9 1234 5678');
 assert.equal(V.formatPhone('+56412345678',false),'41 234 5678');
 assert.equal(V.formatPhone('+56254215263212'),null);
});
test('Presentación histórica: no truncar ni corregir silenciosamente los datos',()=>{
 const a=app.indexOf(' function renderContactPhone('),b=app.indexOf(' function withRequestContactSnapshot(',a);
 const x=app.indexOf(' function rutOk('),y=app.indexOf(' function validateClient(',x);
 const f=runInNewContext(app.slice(x,y)+app.slice(a,b)+';({renderContactPhone,renderContactRut})',{V,escapeHtml:s=>String(s).replaceAll('<','&lt;')});
 assert.equal(f.renderContactPhone('912345678'),'+56 9 1234 5678');
 assert.match(f.renderContactPhone('+56254215263212'),/\+56254215263212.*Teléfono inválido/);
 assert.match(f.renderContactRut('11111111-1'),/11111111-1.*RUT inválido/);
 assert.equal(f.renderContactRut(null),'—');
 assert.equal(f.renderContactRut('76523465-4'),'76.523.465-4');
 assert.match(app,/<strong>Empresa<\/strong>[^<]*<\/p><p><strong>RUT de empresa<\/strong>/);
});
test('Ambas distribuciones tienen prefijo y validadores idénticos',()=>{
 for(const p of ['frontend_estatico/index.html','core/templates/core/index.html'])assert.match(read(p),/class="phone-prefix"[^>]*>\+56<\/span>/);
 assert.equal(app,read('static/sefel/js/app.js'));assert.equal(read('frontend_estatico/validaciones.js'),read('static/sefel/js/validaciones.js'));
 assert.equal(read('frontend_estatico/styles.css'),read('static/sefel/css/styles.css'));
});
