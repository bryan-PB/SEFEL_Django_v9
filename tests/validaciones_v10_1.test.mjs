import test from 'node:test';
import assert from 'node:assert/strict';
import {validName,validEmail,validDescription,validPhone,validateRequest,plausibleFileStructure} from '../supabase/functions/_shared/core.ts';
const sample={nombre:'María José Peñailillo',correo:'maria@empresa.cl',telefono:'+56 9 1234 5678',servicio:'estructuras',comuna:'Coelemu',descripcion:'Construcción de una bodega industrial para almacenar materiales.',acepta_datos:true,corporativo:false};
test('V10.1: nombre, correo, teléfono y texto correctos',()=>{
 assert.equal(validName(sample.nombre),true);
 assert.equal(validEmail(sample.correo),true);
 assert.equal(validPhone(sample.telefono),true);
 assert.equal(validDescription(sample.descripcion),true);
 assert.deepEqual(validateRequest(sample),{});
});
test('V10.1: no admite nombre solamente numérico ni correo mal escrito',()=>{
 assert.equal(validName('4324242423424'),false);
 assert.equal(validEmail('2424234@gmail.cl'),false);
 assert.ok(validateRequest({...sample,nombre:'4324242423424'}).nombre);
});
test('V10.1: texto repetido no se registra',()=>{
 assert.equal(validDescription('asdfghjk asdfghjk asdfghjk asdfghjk'),false);
 assert.ok(validateRequest({...sample,descripcion:'asdfghjk asdfghjk asdfghjk asdfghjk'}).descripcion);
});
test('V10.1: catálogo de servicios dinámico y comunas autorizadas',()=>{
 assert.deepEqual(validateRequest({...sample,servicio:'servicio_montaje'}, {serviceIds:['servicio_montaje'],validCommunes:['Coelemu']}),{});
 assert.ok(validateRequest({...sample,comuna:'123'}, {validCommunes:['Coelemu']}).comuna);
});
test('V10.1: detecta PNG con contenido inválido',()=>{
 const header=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
 assert.equal(plausibleFileStructure('image/png',header,new Uint8Array([0,1,2,3]),100),false);
});
