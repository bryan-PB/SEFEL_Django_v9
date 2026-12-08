import {fileManifestWithDigests} from '../_shared/file-manifest.ts';
Deno.test('distingue contenido de archivos con mismo nombre y tamaño',async()=>{
 const a=new File(['ABCDE'],'plano.pdf',{type:'application/pdf'});
 const b=new File(['ABCDF'],'plano.pdf',{type:'application/pdf'});
 const [first]=await fileManifestWithDigests([a]);
 const [other]=await fileManifestWithDigests([b]);
 if(first.sha256===other.sha256)throw Error('Hash no distingue contenido');
 const [again]=await fileManifestWithDigests([a]);
 if(first.sha256!==again.sha256)throw Error('Hash inestable');
});
Deno.test('el servidor conserva archivos cuando el resultado SQL es incierto',async()=>{
 const src=await Deno.readTextFile(new URL('../submit-request/handler.ts',import.meta.url));
 if(!src.includes('storagePaths.length&&!saveStarted'))throw Error('Falta protección de limpieza');
 if(src.indexOf('saveStarted=true;')>src.indexOf("await admin.rpc('sefel_quote_request_once'"))throw Error('Protección posterior al guardado');
 if(!src.includes("ENABLE_QUOTE_RECEIPTS')==='true'"))throw Error('Falta bandera');
 if(!src.includes('record.replayed===true'))throw Error('Falta recuperación en carrera');
});
