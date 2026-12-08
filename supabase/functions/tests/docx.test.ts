import {validDocxArchive} from '../_shared/docx.ts';
import {makeZip,standardParts} from './docx-fixture.ts';
const enc=new TextEncoder();
Deno.test('DOCX: estructura normal y comprimida reconocidas',async()=>{
 for(const deflate of [false,true])if(!await validDocxArchive(await makeZip(standardParts,deflate)))throw Error('Documento rechazado');
});
Deno.test('DOCX: ZIP genérico, macros, contenido incrustado y rutas peligrosas rechazados',async()=>{
 const invalid:Record<string,string>[]=[{'archivo.txt':'texto'},{...standardParts,'word/vbaProject.bin':'macro'},{...standardParts,'word/embeddings/obj.bin':'objeto'},{...standardParts,'../document.xml':'ruta'},{...standardParts,'word/document.xml':'texto sin XML'}];
 for(const parts of invalid)if(await validDocxArchive(await makeZip(parts)))throw Error('Archivo inseguro aceptado');
});
Deno.test('DOCX: truncado y extensión renombrada rechazados',async()=>{
 if(await validDocxArchive((await makeZip()).slice(0,-10))||await validDocxArchive(enc.encode('%PDF-1.4 fake %%EOF')))throw Error('Archivo inválido aceptado');
});
Deno.test('DOCX: datos alterados con CRC original rechazados',async()=>{
 const bytes=await makeZip();bytes[30+'[Content_Types].xml'.length+8]^=1;
 if(await validDocxArchive(bytes))throw Error('CRC incorrecto aceptado');
});
