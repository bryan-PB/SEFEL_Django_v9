import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const sql=read('docs/sql/activar_adjuntos_docx_staging.sql');

function requestMapper(){
 const start=app.indexOf(' function withRequestContactSnapshot(request){');
 const end=app.indexOf(' async function refreshDashboard(){',start);
 assert.ok(start>0&&end>start,'Debe existir el helper reutilizable de contactos');
 return runInNewContext(app.slice(start,end)+';withRequestContactSnapshot',{});
}
test('dos cotizaciones del mismo correo conservan nombres y teléfonos independientes',()=>{
 const map=requestMapper();
 const client={id:'cliente-1',nombre:'Juan Antiguo',correo:'contacto@empresa.test',
  telefono:'912345678',empresa:{rut_empresa:'11111111-1',razon_social:'Razón base'}};
 const one=map({id:'solicitud-1',cliente:client,
  contacto_nombre:'María Rivera',contacto_correo:'contacto@empresa.test',
  contacto_telefono:'987654321',empresa_rut_enviada:null,
  empresa_razon_social_enviada:null});
 const two=map({id:'solicitud-2',cliente:client,
  contacto_nombre:'Pedro García',contacto_correo:'contacto@empresa.test',
  contacto_telefono:'912345678',empresa_rut_enviada:'11111111-1',
  empresa_razon_social_enviada:'Construcción del Norte'});
 assert.equal(one.cliente.nombre,'María Rivera');
 assert.equal(one.cliente.telefono,'987654321');
 assert.equal(one.cliente.empresa,null);
 assert.equal(two.cliente.nombre,'Pedro García');
 assert.equal(two.cliente.empresa.razon_social,'Construcción del Norte');
 assert.equal(client.nombre,'Juan Antiguo','No modificar el objeto del contacto compartido');
});
test('cotización histórica sin columnas de instantánea usa el contacto anterior',()=>{
 const map=requestMapper(),old={cliente:{nombre:'Dato heredado',correo:'old@example.test'}};
 assert.equal(map(old),old);
});
test('SQL preparada protege nombres y empresas anteriores',()=>{
 assert.match(sql,/ADD COLUMN IF NOT EXISTS contacto_nombre text/);
 assert.match(sql,/ADD COLUMN IF NOT EXISTS contacto_correo text/);
 assert.match(sql,/ADD COLUMN IF NOT EXISTS contacto_telefono text/);
 assert.match(sql,/ADD COLUMN IF NOT EXISTS empresa_rut_enviada text/);
 assert.match(sql,/ADD COLUMN IF NOT EXISTS empresa_razon_social_enviada text/);
 assert.match(sql,/on conflict\(rut_empresa\) do nothing returning id into v_empresa/);
 assert.match(sql,/on conflict\(correo\) do nothing returning id into v_cliente/);
 assert.doesNotMatch(sql,/on conflict\(correo\) do update set nombre/i);
 assert.match(sql,/trim\(p_nombre\),lower\(trim\(p_correo\)\),trim\(p_telefono\),p_empresa_rut,p_razon_social/);
 assert.match(sql,/Históricos: el backfill refleja el estado ACTUAL/);
});
test('el correo de confirmación usa el contacto registrado en la cotización',()=>{
 const worker=read('supabase/functions/mail-worker/index.ts');
 assert.match(worker,/contacto_nombre/);
 assert.match(worker,/request\.contacto_nombre\|\|request\.cliente\?\.nombre/);
});
