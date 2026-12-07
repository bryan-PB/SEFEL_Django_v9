import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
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


// ZIP mínimo con cabeceras coherentes y CRC32. No se guarda ningún documento real.
function crc32(bytes){
 let crc=0xffffffff;
 for(const b of bytes){
  crc^=b;
  for(let i=0;i<8;i++)crc=(crc>>>1)^(0xedb88320&-(crc&1));
 }
 return (crc^0xffffffff)>>>0;
}
function buildTestDocx(extra=[]){
 const entries=[
  ['[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
  ['_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>'],
  ['word/document.xml','<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p/></w:body></w:document>'],
  ...extra
 ];
 const locals=[],central=[];let offset=0;
 for(const [path,body] of entries){
  const name=Buffer.from(path),data=Buffer.from(body);
  const size=data.length,crc=crc32(data);
  const local=Buffer.alloc(30+name.length+size);
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);
  local.writeUInt32LE(crc,14);local.writeUInt32LE(size,18);local.writeUInt32LE(size,22);
  local.writeUInt16LE(name.length,26);name.copy(local,30);data.copy(local,30+name.length);
  locals.push(local);
  const row=Buffer.alloc(46+name.length);
  row.writeUInt32LE(0x02014b50,0);row.writeUInt16LE(20,4);row.writeUInt16LE(20,6);
  row.writeUInt32LE(crc,16);row.writeUInt32LE(size,20);row.writeUInt32LE(size,24);
  row.writeUInt16LE(name.length,28);row.writeUInt32LE(offset,42);name.copy(row,46);
  central.push(row);offset+=local.length;
 }
 const centralSize=central.reduce((sum,b)=>sum+b.length,0);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);
 end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
 end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,...central,end]);
}
test('DOCX con ZIP y entradas coherentes pasa comprobación estructural en ambos lados',async()=>{
 const data=buildTestDocx();
 const file=new File([data],'plan-de-trabajo.docx',{
  type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
 });
 assert.equal(plausibleDocx(data),true);
 assert.equal(await frontend.verifyFile(file,{allowDocx:true}),null);
});
test('ZIP con índice falsificado o macro es rechazado',async()=>{
 const data=buildTestDocx();
 const tampered=Buffer.from(data),centralOffset=tampered.readUInt32LE(tampered.length-22+16);
 tampered[centralOffset+46]^=1;
 const macro=buildTestDocx([['word/vbaProject.bin','contenido de macro de prueba']]);
 assert.equal(plausibleDocx(tampered),false);
 assert.equal(plausibleDocx(macro),false);
 const file=new File([tampered],'invalido.docx',{
  type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
 });
 assert.notEqual(await frontend.verifyFile(file),null);
});


test('DOCX deshabilitado por defecto, aunque el archivo Word sea estructuralmente correcto',async()=>{
 const file=new File([buildTestDocx()],'documento.docx',{
  type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
 });
 assert.match(await frontend.verifyFile(file),/Word estarán disponibles/);
 assert.equal(await frontend.verifyFile(file,{allowDocx:true}),null);
});

test('la migración pendiente permite DOCX tanto en la tabla como en create_request_v4',()=>{
 const sql=readFileSync(new URL('../docs/sql/activar_adjuntos_docx_staging.sql',import.meta.url),'utf8');
 assert.match(sql,/alter table public\.archivo_solicitud add constraint tipo_adjunto/);
 assert.match(sql,/CREATE OR REPLACE FUNCTION public\.create_request_v4/i);
 assert.match(sql,/v_arch->>'tipo_mime' not in \('image\/jpeg','image\/png','application\/pdf',/i);
 assert.match(sql,/application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document/);
 const edge=readFileSync(new URL('../supabase/functions/submit-request/index.ts',import.meta.url),'utf8');
 assert.match(edge,/mime===DOCX_MIME/);
 assert.match(edge,/plausibleDocx/);
});


test('bucket adjuntos sigue privado y admite Word sin ampliar límites',()=>{
 const conf=readFileSync(new URL('../supabase/config.toml',import.meta.url),'utf8');
 const start=conf.indexOf('[storage.buckets.adjuntos]');
 assert.ok(start>0,'Debe existir configuración del bucket de adjuntos');
 const block=conf.slice(start).split(/\n\s*\[/)[0];
 assert.match(block,/public\s*=\s*false/);
 assert.match(block,/file_size_limit\s*=\s*"10MiB"/);
 assert.match(block,/application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document/);
 for(const mime of ['image/jpeg','image/png','application/pdf'])
   assert.ok(block.includes(mime),mime);
});


test('reintentos del mismo formulario conservan UUID y evita duplicar PK en servidor',()=>{
 const app=readFileSync(new URL('../frontend_estatico/app.js',import.meta.url),'utf8');
 const backend=readFileSync(new URL('../supabase/functions/submit-request/index.ts',import.meta.url),'utf8');
 assert.match(app,/quoteRequestId=crypto\.randomUUID\(\)/);
 assert.match(app,/body\.set\('submission_id',quoteRequestId\)/);
 assert.match(backend,/const suppliedId=String\(form\.get\('submission_id'\)\|\|''\)/);
 assert.match(backend,/const id=suppliedId\|\|crypto\.randomUUID\(\)/);
 assert.match(backend,/validChallengeId\(suppliedId\)/);
});
