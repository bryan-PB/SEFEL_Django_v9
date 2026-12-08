import {validDocxArchive} from '../_shared/docx.ts';
const enc=new TextEncoder();
export const standardParts:Record<string,string>={
 '[Content_Types].xml':'<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
 '_rels/.rels':'<Relationships><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"/></Relationships>',
 'word/document.xml':'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>'
};
export function makeZip(parts:Record<string,string>=standardParts){
 const local:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0;
 for(const [name,text] of Object.entries(parts)){
  const n=enc.encode(name),data=enc.encode(text),a=new Uint8Array(30+n.length+data.length),b=new Uint8Array(46+n.length);
  const x=new DataView(a.buffer),y=new DataView(b.buffer);
  x.setUint32(0,0x04034b50,true);x.setUint16(4,20,true);x.setUint32(18,data.length,true);x.setUint32(22,data.length,true);x.setUint16(26,n.length,true);a.set(n,30);a.set(data,30+n.length);
  y.setUint32(0,0x02014b50,true);y.setUint16(4,20,true);y.setUint16(6,20,true);y.setUint32(20,data.length,true);y.setUint32(24,data.length,true);y.setUint16(28,n.length,true);y.setUint32(42,offset,true);b.set(n,46);
  local.push(a);central.push(b);offset+=a.length;
 }
 const length=central.reduce((sum,p)=>sum+p.length,0),e=new Uint8Array(22),v=new DataView(e.buffer);
 v.setUint32(0,0x06054b50,true);v.setUint16(8,local.length,true);v.setUint16(10,local.length,true);v.setUint32(12,length,true);v.setUint32(16,offset,true);
 const out=new Uint8Array(offset+length+22);let pos=0;for(const p of [...local,...central,e]){out.set(p,pos);pos+=p.length;}return out;
}
Deno.test('DOCX: estructura normal reconocida',async()=>{if(!await validDocxArchive(makeZip()))throw Error('Documento rechazado');});
Deno.test('DOCX: ZIP genérico, macros, contenido incrustado y rutas peligrosas rechazados',async()=>{
 for(const parts of [{'archivo.txt':'texto'},{...standardParts,'word/vbaProject.bin':'macro'},{...standardParts,'word/embeddings/obj.bin':'objeto'},{...standardParts,'../document.xml':'ruta'},{...standardParts,'word/document.xml':'texto sin XML'}]){
  if(await validDocxArchive(makeZip(parts)))throw Error('Archivo inseguro aceptado');
 }
});
Deno.test('DOCX: truncado y extensión renombrada rechazados',async()=>{
 if(await validDocxArchive(makeZip().slice(0,-10))||await validDocxArchive(enc.encode('%PDF-1.4 fake %%EOF')))throw Error('Archivo inválido aceptado');
});
