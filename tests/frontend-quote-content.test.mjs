import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';
import {validateRequest,validName,validCompany,validQuoteEmail,validDescription,rutNormalized} from '../supabase/functions/_shared/core.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const context={};runInNewContext(read('frontend_estatico/validaciones.js'),context);
const V=context.SEFEL_VALIDATORS;
const bad='dafafadsadadsad adasdadadad adasdasdasdas asdadadasd';
const valid={nombre:'María José Soto',correo:'maria@empresa.cl',telefono:'+56 9 1234 5678',servicio:'estructuras',comuna:'Coelemu',descripcion:'Fabricación de estructuras metálicas para bodega industrial.',acepta_datos:true,corporativo:true,rut_empresa:'77.600.762-5',razon_social:'Construcciones del Sur SpA'};
test('Regresión: servidor rechaza tres campos pese al correo real',()=>{
 const errors=validateRequest({...valid,rut_empresa:'11.111.111-1',razon_social:'caca',descripcion:bad});
 for(const field of ['rut_empresa','razon_social','descripcion'])assert.ok(errors[field],field);
 assert.equal(errors.correo,undefined);
});
test('Navegador y servidor coinciden para los ejemplos de relleno',()=>{
 for(const name of ['caca popo','asdf qwer']){assert.ok(V.clientName(name));assert.equal(validName(name),false);}
 for(const company of ['caca','popo SpA']){assert.ok(V.company(company));assert.equal(validCompany(company),false);}
 assert.ok(V.description(bad,{minimum:30,words:4}));assert.equal(validDescription(bad),false);
 assert.ok(V.quoteEmail('caca@popo.cl'));assert.equal(validQuoteEmail('caca@popo.cl'),false);
 assert.equal(rutNormalized('11.111.111-1'),null);
});
test('Nombres, correos empresariales y descripciones técnicas legítimas',()=>{
 assert.deepEqual(validateRequest(valid),{});
 assert.equal(V.clientName('María José Soto'),null);
 assert.equal(V.company('Construcciones del Sur SpA'),null);
 assert.equal(V.quoteEmail('maria+ventas@empresa.cl'),null);
 assert.equal(validQuoteEmail('maria+ventas@empresa.cl'),true);
 assert.equal(V.description(valid.descripcion,{minimum:30,words:4}),null);
 assert.equal(V.description('Soldadura MIG MAG en perfiles ASTM A36 y reparación de soportes.',{minimum:30,words:4}),null);
});
test('Archivos de validación coinciden en ambas versiones',()=>assert.equal(read('frontend_estatico/validaciones.js'),read('static/sefel/js/validaciones.js')));
