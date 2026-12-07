import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {validPhone,validName,validEmail,validDescription,plausibleDocx} from '../supabase/functions/_shared/core.ts';
const require=createRequire(import.meta.url);
const frontend=require('../frontend_estatico/validaciones.js');

test('el teléfono móvil chileno válido se acepta en servidor y navegador',()=>{
 for(const phone of ['+56 9 1234 5678','912345678','+56 2 2345 6789']){
  assert.equal(validPhone(phone),true,phone);
  assert.equal(frontend.phone(phone),null,phone);
 }
});

test('se rechazan teléfonos cortos, repetitivos o imposibles por estructura',()=>{
 for(const phone of ['+56 9 8668 8','999999999999999','111111111','123456789','abc','+56 9 123']){
  assert.equal(validPhone(phone),false,phone);
  assert.notEqual(frontend.phone(phone),null,phone);
 }
});

test('nombres: letras chilenas y sin relleno evidente',()=>{
 for(const n of ['María José Soto',"Jean-Pierre O'Higgins",'Juan Pérez']){
  assert.equal(validName(n),true,n);
  assert.equal(frontend.clientName(n),null,n);
 }
 for(const n of ['aaaa bbbb','12345 67890','asdf qwerty','jjjjjj jjjjjj']){
  assert.equal(validName(n),false,n);
  assert.notEqual(frontend.clientName(n),null,n);
 }
});

test('un correo sintácticamente válido no demuestra que exista',()=>{
 assert.equal(validEmail('caca@popo.cl'),true);
 assert.equal(frontend.email('caca@popo.cl'),null);
 assert.equal(validEmail('correo@@dominio.cl'),false);
});

test('se detecta texto de relleno',()=>{
 const invalid='asdf qwerty zxcv letras sin sentido';
 assert.equal(validDescription(invalid),false);
 assert.notEqual(frontend.description(invalid,{minimum:30,words:4}),null);
});

test('un archivo ZIP arbitrario no es suficiente para DOCX',()=>{
 const bytes=new Uint8Array(120);
 bytes.set([80,75,3,4],0);
 assert.equal(plausibleDocx(bytes),false);
});

test('validación de adjuntos: DOC antiguo excluido y DOCX incompleto rechazado',async()=>{
 const oldDoc=new File([new Uint8Array(200)],'prueba.doc',{type:'application/msword'});
 const badDocx=new File([new Uint8Array([80,75,3,4,0,0,0,0])],'prueba.docx',{
  type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
 });
 assert.notEqual(await frontend.verifyFile(oldDoc),null);
 assert.notEqual(await frontend.verifyFile(badDocx),null);
});
