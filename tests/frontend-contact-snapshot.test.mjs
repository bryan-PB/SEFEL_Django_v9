import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');const begin=app.indexOf(' function withRequestContactSnapshot('),end=app.indexOf(' async function refreshDashboard(',begin);
const normalize=runInNewContext(app.slice(begin,end)+';withRequestContactSnapshot',{});
const client={id:'c',nombre:'Nombre actual',correo:'actual@example.test',telefono:'999999999',empresa:{rut_empresa:'12345678-5',razon_social:'Empresa actual'}};
test('cotización original no se mezcla con ficha actual',()=>{
 const r=normalize({cliente:client,contacto_origen:'original',contacto_nombre:'Nombre anterior',contacto_correo:'anterior@example.test',contacto_telefono:'912345678',empresa_rut_enviada:'12345678-5',empresa_razon_social_enviada:'Empresa anterior'});
 assert.equal(r.cliente.nombre,'Nombre anterior');assert.equal(r.cliente.empresa.razon_social,'Empresa anterior');assert.equal(client.nombre,'Nombre actual');
});
test('particular sigue particular aunque ficha actual tenga empresa',()=>{
 const r=normalize({cliente:client,contacto_origen:'original',contacto_nombre:'Nombre anterior',empresa_rut_enviada:null});assert.equal(r.cliente.empresa,null);
});
test('histórico conserva origen y UI lo explica',()=>{
 const r=normalize({cliente:client,contacto_origen:'historico',contacto_nombre:'Copia anterior'});assert.equal(r.cliente.nombre,'Copia anterior');assert.match(app,/Contacto histórico: copia/);assert.equal(app,read('static/sefel/js/app.js'));
});
test('compatibilidad con base anterior a migración',()=>{const r={cliente:client};assert.equal(normalize(r),r);});
