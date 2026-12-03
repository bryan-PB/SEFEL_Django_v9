import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const frontend=readFileSync(new URL('../frontend_estatico/app.js',import.meta.url),'utf8');
const django=readFileSync(new URL('../static/sefel/js/app.js',import.meta.url),'utf8');
const sql=readFileSync(new URL('../supabase/migrations/20261203_operator_least_privilege.sql',import.meta.url),'utf8');
test('JavaScript de Netlify y Django es idéntico',()=>assert.equal(frontend,django));
test('El panel operador no consulta proyectos ni notificaciones administrativas',()=>{
 assert.ok(frontend.includes("const canReadAdminData=staffRole==='administrador';"));
 assert.ok(frontend.includes("canReadAdminData?sb.from('proyecto')"));
 assert.ok(frontend.includes("canReadAdminData?sb.from('notificacion')"));
});
test('La migración limita notificaciones y datos privados al administrador',()=>{
 for(const policy of ['notificaciones_ver','proyecto_admin_ver','docs_ver','foto_ver']){
  assert.ok(sql.includes('ALTER POLICY '+policy),policy);
 }
 assert.ok(sql.includes('TO anon, authenticated;'));
 assert.ok(sql.includes("bucket_id = 'adjuntos'"));
 assert.ok(sql.includes("bucket_id = 'proyectos'"));
});
test('No se conceden privilegios TRUNCATE a visitantes y operadores',()=>{
 assert.match(sql,/REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public/);
 assert.doesNotMatch(sql,/\b(?:DELETE|TRUNCATE)\s+FROM\s+public\.solicitud/i);
});
